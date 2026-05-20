/**
 * Beauty Bar FAQ knowledge — 16 hardcoded topics.
 * Embedded directly in the system prompt so Claude always has the answers
 * without needing a tool call (faster, more reliable).
 */

export interface FaqTopic {
  id: string
  topic_ar: string
  topic_en: string
  keywords: string[]
  answer_ar: string
  answer_en: string
}

export const FAQ_TOPICS: FaqTopic[] = [
  {
    id: 'location',
    topic_ar: 'مكان المتجر',
    topic_en: 'Store Location',
    keywords: ['مكان', 'فرع', 'عنوان', 'فين', 'location', 'branch', 'address', 'where', 'makan', 'fein'],
    answer_ar: 'إحنا متجر أونلاين فقط — مفيش فرع. بنشحن لكل مصر + شحن دولي. لو في القاهرة أو الجيزة، تقدري تعاينيها مع المندوب قبل ما تقبلي الأوردر.',
    answer_en: 'We are an online store only — no physical branch. We ship to all of Egypt + international shipping available. In Cairo/Giza, you can inspect with the courier before accepting.',
  },
  {
    id: 'restock',
    topic_ar: 'إعادة توفير المنتج',
    topic_en: 'Restock / Sold Out',
    keywords: ['هتنزل', 'تاني', 'خلص', 'نفذ', 'restock', 'sold out', 'back in stock', 'available again', 'nefed', '5eles'],
    answer_ar: 'المنتج ده خلص حالياً بس غالباً هيرجع تاني. هنبلغك أول ما ينزل.',
    answer_en: 'This product is currently sold out but likely to restock. We\'ll notify you when it\'s available again.',
  },
  {
    id: 'shipping',
    topic_ar: 'الشحن والتوصيل',
    topic_en: 'Shipping & Delivery Time',
    keywords: ['شحن', 'توصيل', 'هيوصل', 'امتى', 'كام يوم', 'shipping', 'delivery', 'how long', 'days', 'sha7n', 'tawseel', 'emta'],
    answer_ar: 'القاهرة: ١-٢ يوم عمل. المحافظات: ٣-٥ أيام عمل. بنشحن لكل مصر وكمان شحن دولي.',
    answer_en: 'Cairo: 1-2 business days. Other governorates: 3-5 business days. We ship to all of Egypt and internationally.',
  },
  {
    id: 'payment',
    topic_ar: 'طرق الدفع',
    topic_en: 'Payment Methods',
    keywords: ['دفع', 'فيزا', 'كاش', 'تقسيط', 'فودافون كاش', 'انستاباي', 'payment', 'pay', 'visa', 'cash', 'installment', 'instapay', 'vodafone', 'daf3'],
    answer_ar: 'كاش عند الاستلام (COD)، فيزا/ماستركارد، إنستاباي، فودافون كاش، وتقسيط عن طريق Tirra/Souhoola/ValU/Halan/Sympl. خارج القاهرة: مطلوب ٥٠٪ مقدم.',
    answer_en: 'Cash on delivery (COD), Visa/Mastercard, InstaPay, Vodafone Cash, and installments via Tirra/Souhoola/ValU/Halan/Sympl. Outside Cairo: 50% deposit required.',
  },
  {
    id: 'inspection',
    topic_ar: 'معاينة قبل الاستلام',
    topic_en: 'Inspection Before Delivery',
    keywords: ['معاينة', 'اشوف', 'افتح', 'قبل', 'inspection', 'check', 'before', 'open', 'mo3ayna', 'ashof'],
    answer_ar: 'المعاينة متاحة في القاهرة والجيزة بس. تقدري تشوفي المنتج مع المندوب وترجعيه معاه لو فيه مشكلة. البرفيومات مينفعش تتفتح (بس فيه QR code للتحقق).',
    answer_en: 'Inspection available in Cairo/Giza only. Check with the courier, return with them if there\'s an issue. Perfumes cannot be opened (but QR code verification is available).',
  },
  {
    id: 'contact',
    topic_ar: 'طرق التواصل',
    topic_en: 'How to Contact Us',
    keywords: ['تواصل', 'اكلم', 'رقم', 'واتساب', 'contact', 'reach', 'call', 'whatsapp', 'number', 'etkalam', 'ra2m'],
    answer_ar: 'تقدري تكلمينا على واتساب: 01004021098',
    answer_en: 'You can reach us on WhatsApp: 01004021098',
  },
  {
    id: 'return',
    topic_ar: 'سياسة الإرجاع',
    topic_en: 'Return Policy',
    keywords: ['ارجاع', 'رجع', 'ريتيرن', 'return', 'refund', 'send back', 'rag3', 'erga3'],
    answer_ar: 'ادخلي على https://account.beauty-bareg.net ← فعّلي الإيميل ← اختاري الأوردر ← حددي المنتجات ← اطلبي إرجاع. فريق الدعم هيتواصل معاكي.',
    answer_en: 'Go to https://account.beauty-bareg.net → verify email → select order → mark items → request return. Support team will follow up.',
  },
  {
    id: 'exchange',
    topic_ar: 'سياسة الاستبدال',
    topic_en: 'Exchange Policy',
    keywords: ['استبدال', 'بدل', 'غير', 'exchange', 'swap', 'change', 'estebdal', 'badel'],
    answer_ar: 'الاستبدال متاح خلال ١٤ يوم. قدّمي طلب على https://beauty-bareg.net/apps/yanet-return والفريق هيتواصل معاكي.',
    answer_en: 'Exchange available within 14 days. Submit at https://beauty-bareg.net/apps/yanet-return. Team will contact you.',
  },
  {
    id: 'price',
    topic_ar: 'أسعار المنتجات',
    topic_en: 'Price Inquiry',
    keywords: ['بكام', 'سعر', 'price', 'how much', 'cost', 'bekam', 'se3r'],
    answer_ar: 'الأسعار موجودة على كل صفحة منتج على https://beauty-bareg.net/',
    answer_en: 'Prices are on each product page at https://beauty-bareg.net/',
  },
  {
    id: 'how_to_order',
    topic_ar: 'طريقة الطلب',
    topic_en: 'How to Order',
    keywords: ['اطلب', 'ازاي اطلب', 'طلب', 'order', 'how to order', 'buy', 'etlob', 'ezay atlob'],
    answer_ar: 'تقدري تطلبي مباشرة من https://beauty-bareg.net/',
    answer_en: 'You can order directly from https://beauty-bareg.net/',
  },
  {
    id: 'discount_rules',
    topic_ar: 'قواعد كود الخصم',
    topic_en: 'Discount Code Rules',
    keywords: ['كود', 'خصم', 'اكتر من كود', 'discount', 'code', 'coupon', 'multiple', 'kod', '5asm'],
    answer_ar: 'كود خصم واحد بس لكل أوردر — النظام مش بيسمح بأكتر من كود.',
    answer_en: 'One discount code per order only — the system doesn\'t allow multiple codes.',
  },
  {
    id: 'refund_status',
    topic_ar: 'حالة الاسترداد',
    topic_en: 'Refund Not Received',
    keywords: ['استرداد', 'فلوس', 'مرجعت', 'refund', 'money back', 'not received', 'esterdad', 'feloos', 'marga3etsh'],
    answer_ar: 'الاسترداد بيتم بعد ما نستلم المنتج — خلال ٤ أيام عمل، بنفس طريقة الدفع.',
    answer_en: 'Refund processed after we receive the item — up to 4 business days, same payment method.',
  },
  {
    id: 'authenticity',
    topic_ar: 'أصلي ولا تقليد',
    topic_en: 'Authenticity (Original vs Copy)',
    keywords: ['اصلي', 'اوريجينال', 'تقليد', 'كوبي', 'هاي كوبي', 'original', 'authentic', 'copy', 'fake', 'real', 'asly', 'original', 'high copy'],
    answer_ar: 'الشنط: Mirror/Master Mirror Original. الأحذية: Nike/Converse/NB عادة Original، الباقي Master Mirror. البرفيومات: Master Mirror. الجلد أصلي genuine leather.',
    answer_en: 'Bags: Mirror/Master Mirror Original. Shoes: Nike/Converse/NB usually Original, others Master Mirror. Perfumes: Master Mirror. Leather is genuine.',
  },
  {
    id: 'packaging',
    topic_ar: 'العلبة والإكسسوارات',
    topic_en: 'Packaging & Accessories',
    keywords: ['علبة', 'بوكس', 'داست باج', 'كرتونة', 'box', 'dust bag', 'packaging', '3elba', 'box'],
    answer_ar: 'بعض الشنط بتيجي بالبوكس + داست باج، والباقي بداست باج بس. الأحذية: بوكس + ورق. Adidas/Nike/NB/On Running: بوكس بس.',
    answer_en: 'Some bags come with box + dust bag, others dust bag only. Shoes: box + papers. Adidas/Nike/NB/On Running: box only.',
  },
  {
    id: 'perfume_auth',
    topic_ar: 'أصالة البرفيومات',
    topic_en: 'Perfume Authenticity',
    keywords: ['برفيوم', 'عطر', 'ريحة', 'perfume', 'fragrance', 'scent', 'parfum', 'berfyoom', '3etr'],
    answer_ar: 'برفيومات Master Mirror Original. مش بتتفتح قبل الاستلام، بس فيه QR code للتحقق من الأصالة.',
    answer_en: 'Master Mirror Original perfumes. Can\'t be opened before delivery, but QR code verification is available.',
  },
  {
    id: 'leather',
    topic_ar: 'جودة الجلد',
    topic_en: 'Leather Quality',
    keywords: ['جلد', 'leather', 'genuine', 'real leather', 'geld'],
    answer_ar: 'أيوه، منتجاتنا جلد أصلي genuine leather ✔️',
    answer_en: 'Yes, our products are genuine leather ✔️',
  },
]

/**
 * Build the FAQ section for the system prompt.
 * Claude gets all answers embedded so it never needs a tool call for FAQ.
 */
export function buildFaqPromptSection(): string {
  const lines = ['## FAQ Knowledge Base — Beauty Bar Policies\n']
  lines.push('You KNOW these answers. Respond directly without using any tool. Match the customer\'s language.\n')

  for (const faq of FAQ_TOPICS) {
    lines.push(`### ${faq.topic_en} (${faq.topic_ar})`)
    lines.push(`**Arabic answer:** ${faq.answer_ar}`)
    lines.push(`**English answer:** ${faq.answer_en}`)
    lines.push(`**Keywords:** ${faq.keywords.join(', ')}`)
    lines.push('')
  }

  return lines.join('\n')
}
