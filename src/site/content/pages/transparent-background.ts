import { TIER_LIMITS } from '@/core/billing/tier-limits'
import { defineContentPage, type CostBills, type EditCases } from '@/core/content'

import { site } from '../../site.config'
import { caseImage, CATEGORY, sizeCountWord, withFirstFrame } from '../landing-shared'
import { baselineOffers, giftCredits, OUTPUT_TIERS, packshotUsd, photoSeconds, plansSentence, product, tierList, tierPixels, uploadLimits, usd, usdRange, type OfferFacts } from '../offer'
import { PLATFORM_SPECS, PLATFORM_SPECS_CHECKED, px } from '../platform-specs'
import { pricingRelated } from '../shared'

// /transparent-background (SEO launch handbook 04-P1, PATCH v3): the first page after the launch
// set. Title, H1 and the five H2s are the handbook's, in its order: Change Background to White
// (the cut-out cases), White Background for Product Photos (the product templates), White
// Background Photo Editor for Online Stores (marketplace rules), Bulk Background Removal for
// Product Catalogs (batch upload is live: Pro and Max), Transparent PNG vs White Background vs
// Listing Photo (one table), then the FAQ. Never "free" in the Title, H1, H2s or buttons; the free
// and paid rules are stated only as the product has them (public, watermarked, non-commercial vs
// private, no watermark, commercial, batch). The generator opens on the cut-out template.
const brand = site.brand.name
const { amazon, etsy, shopify } = PLATFORM_SPECS
const CUT_OUT_TEMPLATE = 'white-background'
// A catalogue of this many products: the bulk bill below.
const CATALOG_PRODUCTS = 10
const { pro, max } = TIER_LIMITS
const [, hd, top] = OUTPUT_TIERS

const dressPhone = caseImage('white-dress-before', 'Real phone photo: an ivory tiered maxi dress with folk flower embroidery hanging on a bedroom door, a bed and a laundry basket in frame')
const dressWhite = caseImage('white-dress-after', 'Real example: the same embroidered dress on a pure white background')

const cutOuts: EditCases = {
  heading: 'Change Background to White',
  intro: `${brand} works as a transparent image creator for the photo you already have: it cuts the product out and drops the background. Each result downloads as a transparent PNG or as a white-background version, so one cut-out covers both.`,
  labels: { before: 'Real phone photo', after: 'Cut-out', reference: 'Reference' },
  items: [
    {
      title: 'A speaker on a cluttered desk',
      change: 'Used as a background transparent maker on a cluttered desk photo: the cables, the desk mat and the room are gone; the grille, the tweeter and the finish stay. A transparent PNG with a soft shadow, ready for any background.',
      before: caseImage('white-speaker-before', 'Real phone photo: a dark grey studio speaker on a green desk mat, cables and a chair behind it'),
      after: caseImage('white-speaker-after', 'Real example: the same speaker cut out on a transparent background with a soft shadow beneath it'),
      transparent: true,
    },
    {
      title: 'Flyaway hair on a busy street',
      change: 'The hardest kind of cut-out: backlit hair against a city street. The street and the passers-by are gone; the fine strands stay as soft see-through edges.',
      before: caseImage('white-hair-before', 'Real phone photo: a model in a camel coat on a city street at golden hour, backlit hair blowing, a light stand and a scooter behind her'),
      after: caseImage('white-hair-after', 'Real example: the same model cut out on a transparent background, every flyaway strand of hair kept'),
      transparent: true,
    },
  ],
}

// Block ③: a catalogue on white, a studio's per-image packshot rate against a batch upload.
function catalogBills({ products }: OfferFacts): CostBills {
  const plan = product('pro_monthly', products)
  const price = plan ? usd(plan.priceUsd) : 'Monthly plans unavailable'
  return {
    heading: 'Bulk Background Removal for Product Catalogs',
    // Answer first (SEO request #08): the batch sizes, then the bill.
    intro: `Pro uploads up to ${pro.batchMax} product photos at once and Max up to ${max.batchMax}, and each comes back cut out on transparent or white. Below, ${CATALOG_PRODUCTS} products on white for a store catalogue: the same job, two bills.`,
    photographer: {
      title: 'A studio packshot quote',
      total: { amount: usdRange({ low: packshotUsd.low * CATALOG_PRODUCTS, high: packshotUsd.high * CATALOG_PRODUCTS }), when: 'delivered in days' },
      lines: [
        { label: `${CATALOG_PRODUCTS} white-background packshots, ${usdRange(packshotUsd)} each`, value: usdRange({ low: packshotUsd.low * CATALOG_PRODUCTS, high: packshotUsd.high * CATALOG_PRODUCTS }) },
        { label: 'Send the products, wait for the shoot', value: 'days' },
      ],
      fine: `Per-image rates for plain-white packshots published in 2026 for the US: ${usdRange(packshotUsd)} (studio price lists). Your quotes will vary.`,
    },
    site: {
      title: brand,
      total: { prefix: plan ? 'from' : '', amount: price, suffix: plan ? '/month' : '', when: `about ${photoSeconds} seconds a photo` },
      lines: [
        { label: plan ? `Pro plan, ${plan.credits.toLocaleString('en-US')} credits a month` : 'Pro plan', value: price },
        { label: 'Photos per upload', value: `Pro up to ${pro.batchMax}, Max up to ${max.batchMax}` },
        { label: 'Each result', value: 'Transparent PNG or white-background JPG' },
      ],
      fine: `Upload a folder of phone photos at once on Pro (${pro.batchMax}) or Max (${max.batchMax}); every product comes back cut out, no watermark, private and cleared for commercial use.`,
    },
  }
}

// The page's one marketplace size table (SEO request #08). The H2 stays the handbook's keyword
// heading; its first sentence gives every number, and the fact cards below carry none.
const sizes = {
  intro: `Amazon needs a pure white main image (RGB 255, 255, 255) of ${px(amazon.minPx)} to ${px(amazon.maxPx)} px on the longest side, over ${px(amazon.zoomPx)} px for zoom; Etsy asks for at least ${px(etsy.minPx)} px wide and tall; and Shopify shows ${px(shopify.squarePx)} × ${px(shopify.squarePx)} px squares best. ${brand} exports ${tierPixels} for a square photo.`,
  table: {
    caption: `Marketplace photo sizes, from Amazon, Etsy and Shopify's own help pages, checked ${PLATFORM_SPECS_CHECKED.en}`,
    headers: ['Platform', 'Background', 'Size rule', `${brand} size`],
    rows: [
      ['Amazon', 'Pure white, RGB 255, 255, 255 (main image)', `${px(amazon.minPx)}–${px(amazon.maxPx)} px on the longest side; over ${px(amazon.zoomPx)} px for zoom`, `${tierList}`],
      ['Etsy', 'Any', `At least ${px(etsy.minPx)} px wide and tall`, `${hd.name} or ${top.name}`],
      ['Shopify', 'Any', `${px(shopify.squarePx)} × ${px(shopify.squarePx)} px square displays best`, `${hd.name} or ${top.name}`],
    ],
  },
} as const

// Question, answer, three steps (SEO request #08; HowTo structured data).
const steps = {
  heading: 'How Do I Remove a Background and Make It Transparent?',
  answer: `Upload a phone photo, pick Studio Product Shot and download the cut-out as a transparent PNG or on pure white, in about ${photoSeconds} seconds.`,
  items: [
    'Take a phone photo with one clear subject.',
    'Upload it and pick Studio Product Shot.',
    'Download the transparent PNG, or the pure white JPG for Amazon, Etsy and Shopify.',
  ],
} as const

const copy = {
  slug: 'transparent-background',
  keyword: 'transparent png maker',
  label: 'Transparent PNG maker',
  module: 'image',
  title: 'Transparent PNG Maker — Remove Background or Make It White',
  description: `Transparent background maker: cut the product out of a phone photo and download a transparent PNG or a pure white image for Amazon, Etsy and Shopify.`,
  h1: 'Transparent PNG Maker: Remove the Background or Make It White',
  subtitle: 'From a phone photo to a clean cut-out, for any background or a pure white main image.',
  answerBlock: `Transparent PNG maker tools cut the subject out of a photo and drop the background. ${brand} does it from one phone photo: pick Studio Product Shot, and the product comes back on a transparent background, ready for white or any layout. Unlike a generic transparent background maker, it keeps labels and soft edges. No prompts, about ${photoSeconds} seconds a photo.`,
  hero: {
    before: withFirstFrame(dressPhone),
    after: dressWhite,
    caption: 'Your phone photo → a pure white main image: the same dress, every embroidered flower kept',
    cta: { label: 'Upload photo', href: '/generate' },
  },
  facts: [
    {
      label: 'Amazon: Pure White Main Image',
      value: `Amazon wants the main image on pure white, and a photo large enough that shoppers can zoom in. ${brand}'s white-background version is pure white, so it can go straight in as the main image.`,
    },
    {
      label: 'Etsy and Shopify Listings',
      value: `Etsy asks for large photos, wide and tall; Shopify displays square product images best. Pick ${brand}'s ${hd.name} or ${top.name} size for both.`,
    },
    {
      label: 'Transparent PNG or Pure White, From One Photo',
      value: `${brand} exports every cut-out as a PNG with a transparent background, in ${sizeCountWord} sizes; the white-background version is the same cut-out on pure white, as a JPG. Upload ${uploadLimits}.`,
    },
  ],
  headings: {
    facts: 'White Background Photo Editor for Online Stores',
    faq: 'Transparent PNG Maker FAQ',
    related: `More From ${brand}`,
  },
  landing: {
    factsNote: `From the platforms' own help pages (Amazon, Etsy, Shopify), checked ${PLATFORM_SPECS_CHECKED.en}. Platforms change their rules; check before you list.`,
    steps,
    factsTable: sizes,
    edits: cutOuts,
    templates: {
      heading: 'White Background for Product Photos',
      intro: 'Start with Studio Product Shot for a cut-out; the other product templates put the same product in a styled scene.',
      categoryKeys: [CATEGORY.products],
      defaultId: CUT_OUT_TEMPLATE,
    },
    compare: {
      heading: 'Transparent PNG vs White Background vs Listing Photo',
      intro: 'Three ways to show a product alone. Pick by where the picture is going.',
      table: {
        caption: 'What each one is and when to use it',
        headers: ['', 'What you upload', 'What you get', 'Use it for'],
        rows: [
          ['Transparent PNG', 'A phone photo of the product', 'The product cut out, no background, soft edges kept', 'Placing on your own colours, banners, ads and site layouts'],
          ['White background', 'The same phone photo', 'The same cut-out on pure white', 'Marketplace main images: Amazon, Etsy, Shopify'],
          ['Listing photo', 'The same phone photo', 'The product in a styled scene with light and props', 'Secondary images, social posts and ads that need a setting'],
        ],
      },
    },
  },
} as const

export const makeTransparentBackground = (offers: OfferFacts) => defineContentPage({
  ...copy,
  costBills: catalogBills(offers),
  faq: [
    {
      question: 'How do I make a transparent PNG from a photo?',
      answer: `Upload the photo to ${brand}, pick Studio Product Shot and generate. The product comes back cut out on a transparent background in about ${photoSeconds} seconds; download it as a transparent PNG or as a white-background version.`,
    },
    {
      question: `Is ${brand} a transparent picture maker for any photo?`,
      answer: `${brand} cuts out most photos, and works best on one with one clear subject: a product, a garment, a person or a pet. As a transparent background maker it keeps the subject's shape, colours, label and texture, and soft edges such as hair or fur come through as see-through strands rather than a hard outline. Very busy or low-light photos are the hardest; check each cut-out before you use it.`,
      link: { href: '/commercial-photography', anchor: 'See more commercial photography examples.' },
    },
    {
      question: 'What is the difference between a PNG transparent maker and a background remover?',
      answer: `A PNG transparent maker saves the cut-out as a PNG with no background at all, so it can sit on any colour or layout, while a background remover may only give you a white or flattened image. ${brand} gives you both from one generation: the transparent PNG and the same cut-out on pure white as a JPG for marketplace main images.`,
    },
    {
      question: 'Can I use the transparent PNG commercially?',
      answer: `Transparent PNGs made with paid ${brand} credits can be used commercially: those photos are private and have no watermark, and Pro and Max plans upload in batches. The ${giftCredits} free credits new users get once make photos that are public, carry a watermark and are for personal, non-commercial use. ${plansSentence(offers)}`,
    },
    {
      question: 'What sizes does the PNG come in?',
      answer: `${brand} exports ${tierPixels} for a square photo, in ${sizeCountWord} aspect ratios from a square listing to a 9:16 story. For Amazon zoom, anything over ${px(amazon.zoomPx)} px works.`,
    },
  ],
  related: [
    { href: '/', anchor: 'AI image to image', note: 'The studio: templates for food, products, rooms, pets and art styles.' },
    { href: '/commercial-photography', anchor: 'Commercial photography', note: 'For shops and sellers who need styled product shots and listings, not only a cut-out.' },
    { href: '/image-to-image-generator', anchor: 'Image to image generator', note: 'For anyone who wants to see how image to image works on a photo.' },
    pricingRelated(offers),
  ],
})

export const transparentBackground = makeTransparentBackground(baselineOffers)
