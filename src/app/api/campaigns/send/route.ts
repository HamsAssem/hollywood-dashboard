import { NextResponse } from 'next/server'
import { getPublicServerClient, getChatServerClient } from '@/lib/chat/supabase-server'
import { sendTemplate, sendText, normalisePhone, getChannelCreds } from '@/lib/whatsapp/client'
import type { TemplateComponent, ChannelCreds } from '@/lib/whatsapp/client'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Campaign channel — the number used for campaigns (+201080019036)
const CAMPAIGN_CHANNEL_ID = '2cc23681-bd8f-4524-8eb3-761c712fd071'

export async function POST(req: Request) {
  try {
    const { campaign_id } = (await req.json()) as { campaign_id: string }
    if (!campaign_id) {
      return NextResponse.json({ success: false, error: 'campaign_id is required' }, { status: 400 })
    }

    const supabase = getPublicServerClient()
    const chatSupabase = getChatServerClient()

    const { data: campaign, error: fetchErr } = await supabase
      .from('campaigns').select('*').eq('id', campaign_id).single()
    if (fetchErr || !campaign) {
      return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 })
    }
    if (campaign.status === 'sending') {
      return NextResponse.json({ success: false, error: 'Campaign is already being sent' }, { status: 400 })
    }
    if (campaign.status === 'completed') {
      return NextResponse.json({ success: false, error: 'Campaign was already sent' }, { status: 400 })
    }

    // Get campaign channel credentials
    const campaignCreds: ChannelCreds | undefined = await getChannelCreds(CAMPAIGN_CHANNEL_ID)

    await supabase.from('campaigns')
      .update({ status: 'sending', started_at: new Date().toISOString() })
      .eq('id', campaign_id)

    const recipients = campaign.recipients as Array<{ name: string; phone: string }>
    let sentCount = 0
    let failedCount = 0
    const errors: Array<{ phone: string; error: string }> = []

    for (const recipient of recipients) {
      try {
        const phone = normalisePhone(recipient.phone)
        if (!phone || phone.length < 8) {
          failedCount++
          errors.push({ phone: recipient.phone, error: 'Invalid phone number' })
          continue
        }

        // Send via campaign channel credentials
        let waMessageId: string | null = null
        if (campaign.message_type === 'template') {
          const components = (campaign.template_components as TemplateComponent[]) ?? []
          const waRes = await sendTemplate(phone, campaign.template_name, campaign.template_language || 'en', components, undefined, campaignCreds)
          waMessageId = waRes.messages?.[0]?.id ?? null
        } else {
          const waRes = await sendText(phone, campaign.custom_message, undefined, campaignCreds)
          waMessageId = waRes.messages?.[0]?.id ?? null
        }

        // Track in campaign_messages for analytics
        try {
          await supabase.from('campaign_messages').insert({
            campaign_id,
            phone,
            customer_name: recipient.name || null,
            wa_message_id: waMessageId,
            status: 'sent',
          })
        } catch (trackErr) {
          console.error('[campaign send] tracking insert error:', trackErr)
        }

        // Log in inbox under campaign channel
        try {
          let customerId: string | null = null
          const { data: existingCustomer } = await chatSupabase
            .from('customer_profiles').select('id').eq('phone', phone).maybeSingle()

          if (existingCustomer) {
            customerId = existingCustomer.id
          } else {
            const { data: newCustomer } = await chatSupabase
              .from('customer_profiles')
              .insert({ phone, name: recipient.name || phone })
              .select('id').single()
            customerId = newCustomer?.id ?? null
          }

          if (customerId) {
            const now = new Date().toISOString()

            // Look for conversation on campaign channel
            let conversationId: string | null = null
            const { data: channelConv } = await chatSupabase
              .from('conversations').select('id')
              .eq('customer_id', customerId).eq('channel', 'whatsapp')
              .eq('wa_channel_id', CAMPAIGN_CHANNEL_ID)
              .order('created_at', { ascending: false }).limit(1).maybeSingle()
            conversationId = channelConv?.id ?? null

            // Create new conversation on campaign channel if none exists
            if (!conversationId) {
              const { data: newConv } = await chatSupabase
                .from('conversations')
                .insert({
                  customer_id: customerId,
                  channel: 'whatsapp',
                  status: 'active',
                  last_message_at: now,
                  wa_channel_id: CAMPAIGN_CHANNEL_ID,
                })
                .select('id').single()
              conversationId = newConv?.id ?? null
            }

            if (conversationId) {
              const content = campaign.message_type === 'template'
                ? `[Campaign: ${campaign.name}] Template: ${campaign.template_name}`
                : campaign.custom_message
              await chatSupabase.from('messages').insert({
                conversation_id: conversationId,
                customer_id: customerId,
                role: 'staff',
                content,
                was_sent: true,
                sent_at: now,
                staff_name: 'Campaign',
              })
              await chatSupabase.from('conversations')
                .update({ last_message_at: now }).eq('id', conversationId)
            }
          }
        } catch (logErr) {
          console.error('[campaign send] inbox log error:', logErr)
        }

        sentCount++
        if (sentCount % 10 === 0) {
          await supabase.from('campaigns')
            .update({ sent_count: sentCount, failed_count: failedCount }).eq('id', campaign_id)

          // Check if campaign was stopped by the user
          const { data: freshCampaign } = await supabase
            .from('campaigns').select('status').eq('id', campaign_id).single()
          if (freshCampaign?.status === 'stopped') {
            break
          }
        }
        await new Promise((r) => setTimeout(r, 200))
      } catch (err) {
        failedCount++
        errors.push({ phone: recipient.phone, error: err instanceof Error ? err.message : String(err) })
      }
    }

    // Check if stopped by user
    const { data: checkStopped } = await supabase.from('campaigns').select('status').eq('id', campaign_id).single()
    const wasStopped = checkStopped?.status === 'stopped'
    const finalStatus = wasStopped ? 'stopped' : (failedCount === recipients.length ? 'failed' : 'completed')
    await supabase.from('campaigns').update({
      status: finalStatus, sent_count: sentCount, failed_count: failedCount,
      completed_at: new Date().toISOString(),
      send_errors: errors.length > 0 ? errors : null,
    }).eq('id', campaign_id)

    return NextResponse.json({ success: true, data: { sent: sentCount, failed: failedCount, errors: errors.slice(0, 20) } })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns/send POST]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
