import { NextResponse } from 'next/server'
import { getPublicServerClient, getChatServerClient } from '@/lib/chat/supabase-server'
import { sendTemplate, sendText, normalisePhone, getChannelCreds } from '@/lib/whatsapp/client'
import type { TemplateComponent, ChannelCreds } from '@/lib/whatsapp/client'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const CAMPAIGN_CHANNEL_ID = '2cc23681-bd8f-4524-8eb3-761c712fd071'

export async function GET() {
  try {
    const supabase = getPublicServerClient()
    const chatSupabase = getChatServerClient()
    const now = new Date().toISOString()
    const campaignCreds: ChannelCreds | undefined = await getChannelCreds(CAMPAIGN_CHANNEL_ID)

    const { data: dueCampaigns, error: fetchErr } = await supabase
      .from('campaigns').select('*').eq('status', 'scheduled')
      .lte('scheduled_at', now).order('scheduled_at', { ascending: true }).limit(5)

    if (fetchErr) throw fetchErr
    if (!dueCampaigns || dueCampaigns.length === 0) {
      return NextResponse.json({ success: true, message: 'No campaigns due', processed: 0 })
    }

    const results: Array<{ id: string; name: string; sent: number; failed: number }> = []

    for (const campaign of dueCampaigns) {
      await supabase.from('campaigns')
        .update({ status: 'sending', started_at: new Date().toISOString() }).eq('id', campaign.id)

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

          if (campaign.message_type === 'template') {
            const components = (campaign.template_components as TemplateComponent[]) ?? []
            await sendTemplate(phone, campaign.template_name, campaign.template_language || 'en', components, undefined, campaignCreds)
          } else {
            await sendText(phone, campaign.custom_message, undefined, campaignCreds)
          }

          try {
            let customerId: string | null = null
            const { data: existingCustomer } = await chatSupabase
              .from('customer_profiles').select('id').eq('phone', phone).maybeSingle()

            if (existingCustomer) {
              customerId = existingCustomer.id
            } else {
              const { data: newCustomer } = await chatSupabase
                .from('customer_profiles').insert({ phone, name: recipient.name || phone })
                .select('id').single()
              customerId = newCustomer?.id ?? null
            }

            if (customerId) {
              const ts = new Date().toISOString()
              let conversationId: string | null = null

              const { data: channelConv } = await chatSupabase
                .from('conversations').select('id')
                .eq('customer_id', customerId).eq('channel', 'whatsapp')
                .eq('wa_channel_id', CAMPAIGN_CHANNEL_ID)
                .order('created_at', { ascending: false }).limit(1).maybeSingle()
              conversationId = channelConv?.id ?? null

              if (!conversationId) {
                const { data: newConv } = await chatSupabase
                  .from('conversations')
                  .insert({ customer_id: customerId, channel: 'whatsapp', status: 'active', last_message_at: ts, wa_channel_id: CAMPAIGN_CHANNEL_ID })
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
                  sent_at: ts,
                  staff_name: 'Campaign',
                })
                await chatSupabase.from('conversations')
                  .update({ last_message_at: ts }).eq('id', conversationId)
              }
            }
          } catch (logErr) {
            console.error('[campaign cron] inbox log error:', logErr)
          }

          sentCount++
          if (sentCount % 10 === 0) {
            await supabase.from('campaigns')
              .update({ sent_count: sentCount, failed_count: failedCount }).eq('id', campaign.id)
          }
          await new Promise((r) => setTimeout(r, 200))
        } catch (err) {
          failedCount++
          errors.push({ phone: recipient.phone, error: err instanceof Error ? err.message : String(err) })
        }
      }

      const finalStatus = failedCount === recipients.length ? 'failed' : 'completed'
      await supabase.from('campaigns').update({
        status: finalStatus, sent_count: sentCount, failed_count: failedCount,
        completed_at: new Date().toISOString(),
        send_errors: errors.length > 0 ? errors : null,
      }).eq('id', campaign.id)

      results.push({ id: campaign.id, name: campaign.name, sent: sentCount, failed: failedCount })
    }

    return NextResponse.json({ success: true, processed: results.length, results })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns/cron]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
