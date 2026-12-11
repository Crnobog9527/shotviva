import { baselineOffers, type OfferFacts } from '../offer'
import { defineContentPage, type EditCases, type ShootDemo } from '@/core/content'

import { site } from '../../site.config'
import { productBills } from '../home'
import { caseImage, CATEGORY, withFirstFrame } from '../landing-shared'
import { pricingRelated } from '../shared'
import { dayRateUsd, freeImagesLabel, FreeImagesShort, OUTPUT_TIERS, packshotUsd, photoSeconds, plansSentence, SET_PHOTOS, styledShotUsd, tierList, usdRange } from '../offer'
import { PLATFORM_SPECS, px } from '../platform-specs'

// /commercial-photography (建站规格 §4 第一批: "替代方案页 + 成本对比", keyword "commercial
// photography"). Layout from the v3-b landing comp (T44). Platform figures: platform-specs.ts;
// prices: site.config. Shotviva never claims a marketplace allows AI photos: it says the photo
// starts from the real product and that the seller checks the platform's rules.
const brand = site.brand.name
const [, hd, max] = OUTPUT_TIERS
const { amazon, etsy, shopify } = PLATFORM_SPECS

// The tote set (Owner 2026-11-25): the woven leather tote shot on a phone on a kitchen counter
// and three deliverables made from it, the same set as the home page's.
const bagPhone = caseImage('bag-phone', 'Real phone photo: a woven tan leather tote with a gold chain on a marble kitchen counter, keys, a mug and a parcel beside it')
const bagLifestyle = caseImage('bag-lifestyle', 'Real example: the same tote on a café chair by a window, a coffee and a croissant on the table, warm morning light')

const shoot: ShootDemo = {
  heading: { lead: 'One phone photo → ', emphasis: 'a full shoot' },
  intro: 'Shot on a phone on a kitchen counter. Three commercial shots, and the same tote in every one: the woven leather, the stitching, the gold chain.',
  phone: { image: bagPhone, file: 'IMG_3184.jpg', caption: 'Shot on a phone: window light, keys, a mug and a parcel on the counter.' },
  arrow: 'Three looks, same tote',
  results: [
    {
      image: caseImage('bag-listing', 'Real example: the same tote face-on on a pure white background, soft studio light, a marketplace main image'),
      title: 'Marketplace listing',
      template: 'Studio Product Shot',
    },
    { image: bagLifestyle, title: 'Lifestyle scene', template: 'Lifestyle Scene' },
    {
      image: caseImage('bag-promo-en', 'Real example: the same tote on a warm tan studio backdrop on a poster headed New Season Tote'),
      title: 'Promo poster',
      template: 'Promo Poster',
    },
  ],
  bill: {
    photographer: { who: 'Photographer', amount: 'A full shoot', note: 'A commercial photoshoot: booking, studio, styling and retouching' },
    site: { who: brand, amount: 'No reshoot needed', note: 'One snapshot for a listing image, a lifestyle shot and a promo poster' },
    line: 'Choose a different template to use the same photo in a new setting, with no new commercial photography session to book.',
  },
}

// 电商白底图, three cases from easy to hard (Owner 2026-11-12): the live template's speaker, a
// dress on a door, and flyaway hair against a busy street. Cut-outs with an alpha channel sit on
// a checkerboard. All three "before" pictures are real phone photos (Owner 2026-11-21), so their
// alt text says so.
const whiteCases: EditCases = {
  heading: 'White Background Main Images, From Easy to Hard',
  intro: 'Marketplace main images want the product alone on white, and the cut-out is where cheap tools show. Three everyday snapshots, the last one the hardest kind there is: fine flyaway hair against a busy, backlit street.',
  labels: { before: 'Shot on a phone', after: 'Main image', reference: 'Reference' },
  items: [
    {
      title: 'A speaker on a cluttered desk',
      change: 'The cables, the desk mat and the room are gone; the speaker keeps its grille, tweeter and finish. A transparent PNG, ready for any marketplace background.',
      before: caseImage('white-speaker-before', 'Real phone photo: a dark grey studio speaker on a green desk mat, cables and a chair behind it'),
      after: caseImage('white-speaker-after', 'Real example: the same speaker cut out on a transparent background with a soft shadow beneath it'),
      transparent: true,
    },
    {
      title: 'A dress on a bedroom door',
      change: 'Off the hanger and the door, onto pure white: the same dress, steamed smooth, with every embroidered flower, the tassels and the crochet lace where they were.',
      before: caseImage('white-dress-before', 'Real phone photo: an ivory tiered maxi dress with folk flower embroidery hanging on a bedroom door, a bed and a laundry basket in frame'),
      after: caseImage('white-dress-after', 'Real example: the same embroidered dress on a pure white background'),
    },
    {
      title: 'Flyaway hair on a busy street',
      change: 'The hardest cut-out: backlit hair blowing across a city street. The street, the light stand and the passers-by are gone; the fine strands stay, as soft see-through edges in a transparent PNG.',
      before: caseImage('white-hair-before', 'Real phone photo: a model in a camel coat on a city street at golden hour, backlit hair blowing, a light stand and a scooter behind her'),
      after: caseImage('white-hair-after', 'Real example: the same model cut out on a transparent background, every flyaway strand of hair kept'),
      transparent: true,
    },
  ],
}

const copy = {
  slug: 'commercial-photography',
  keyword: 'commercial photography',
  label: 'Commercial product photography',
  module: 'image',
  title: `Commercial Photography Without a Studio (2026) | ${brand}`,
  description: `Commercial photography from one phone photo: listing shots, lifestyle scenes and promo posters, styled and retouched by a template. ${FreeImagesShort}.`,
  h1: 'Commercial Photography From a Phone Photo, No Studio Booked',
  subtitle: 'Listing shots, lifestyle scenes and promo posters from the product photo you already took.',
  answerBlock: `Commercial photography for a small brand usually means booking a commercial photo shoot: a studio day, a photographer and a retoucher. ${brand} does the same job from one phone photo: upload it, pick a template such as White Background or Lifestyle Table, and download a styled, retouched product shot in ${tierList}. New users get ${freeImagesLabel}.`,
  hero: {
    before: withFirstFrame(bagPhone),
    after: bagLifestyle,
    caption: 'Your snapshot → a lifestyle scene: the same tote on a café chair by the window',
    cta: { label: 'Upload photo', href: '/generate' },
  },
  facts: [
    {
      label: `Amazon: Pure White Main Image, ${px(amazon.zoomPx)} px for Zoom`,
      value: `Amazon wants the main image on pure white and ${px(amazon.minPx)} to ${px(amazon.maxPx)} px on the longest side; over ${px(amazon.zoomPx)} px lets shoppers zoom. White Background at ${hd.name} is ${px(hd.px)} px.`,
    },
    {
      label: `Etsy and Shopify: ${px(etsy.minPx)} px and Up`,
      value: `Etsy asks for photos at least ${px(etsy.minPx)} px wide and tall; Shopify says ${px(shopify.squarePx)} × ${px(shopify.squarePx)} px usually displays best for square images. ${hd.name} (${px(hd.px)} px) and ${max.name} (${px(max.px)} px) clear both.`,
    },
    {
      label: 'It Is Still Your Product',
      value: `Marketplaces want photos of the actual item, and Etsy now asks for at least one unedited photo of it in every listing. ${brand} starts from your photo and keeps the product as shot; check each platform's current rules before you list.`,
    },
  ],
  headings: {
    facts: 'Marketplace Photo Rules Your Shots Will Meet',
    faq: 'Commercial Product Photography FAQ',
    related: `More From ${brand}`,
  },
  landing: {
    factsNote: 'From the platforms\' own help pages (Amazon, Etsy, Shopify), checked November 2026. Platforms change their rules; check before you list.',
    shoot,
    edits: whiteCases,
    templates: {
      heading: 'Product Photo Templates: Listings, Scenes and Posters',
      intro: `Every template starts from your phone photo of the product and ends with a finished shot.`,
      categoryKeys: [CATEGORY.products, CATEGORY.beauty],
    },
  },
} as const

export const makeCommercialPhotography = (offers: OfferFacts) => defineContentPage({
  ...copy,
  costBills: productBills(offers,
    `What a Commercial Photographer Costs vs ${brand}`,
    `One product, ${SET_PHOTOS} styled photos, retouched and ready to list. The same job, two bills.`,
    `; a studio day ${usdRange(dayRateUsd)} (Shopify, Jan 2026)`,
  ),
  faq: [
    {
      question: 'How much does commercial product photography cost?',
      answer: `Published 2026 US rates run ${usdRange(packshotUsd)} for a plain packshot, ${usdRange(styledShotUsd)} for a styled shot and ${usdRange(dayRateUsd)} for a studio day. ${brand} makes a styled, retouched photo from your own phone shot in about ${photoSeconds} seconds. ${plansSentence(offers)}`,
    },
    {
      question: 'Can AI replace a commercial photographer?',
      answer:
        'For product photography you can shoot on a phone (listing shots, lifestyle scenes and promo images), yes: the template does the styling and the retouching. Most of the commercial photography a small online shop pays for is the first kind: clean main images and a few styled scenes for listings and ads. For a campaign with models, props and art direction, a commercial photographer still earns the fee.',
      link: { href: '/hospitality-photography', anchor: 'Photographing a hotel or rental? See hospitality photography.' },
    },
    {
      question: 'Are AI product photos allowed on Amazon and Etsy?',
      answer: `Both require images that show the real product accurately, and Etsy now asks for at least one unedited photo of the actual item in each listing. ${brand} starts from your photo and changes only the background, light and scene. Rules change, so check each platform's current image policy before you list.`,
      // 04-P1: the cut-out page, linked from this page's copy with the anchor "transparent PNG".
      link: { href: '/transparent-background', anchor: 'Make a main image as a transparent PNG.' },
    },
    {
      question: 'Do I own the photos?',
      answer: `Photos made with paid ${brand} credits are private, watermark-free and yours to use in listings, ads and social posts. Photos made with the free credits are public with a watermark.`,
    },
    {
      question: 'What should my phone photo look like?',
      answer: 'Daylight, the product in focus, nothing in front of it. A cluttered background is fine; the template replaces it.',
      link: { href: '/', anchor: 'Try your phone photo in our image to image AI studio.' },
    },
  ],
  related: [
    { href: '/', anchor: 'AI image to image', note: 'The studio: templates for food, products, rooms, pets and art styles.' },
    { href: '/image-to-image-generator', anchor: 'Image to image generator', note: 'For anyone who wants to see how image to image works on a photo.' },
    { href: '/ai-restaurant-menu', anchor: 'AI restaurant menu photos', note: 'For restaurants that need menu and delivery-app photos from a phone shot.' },
    pricingRelated(offers),
  ],
})

export const commercialPhotography = makeCommercialPhotography(baselineOffers)
