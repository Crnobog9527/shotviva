import { defineContentPage, type EditCases, type FaqTable } from '@/core/content'

import { site } from '../../site.config'
import { CATEGORY, withFirstFrame } from '../landing-shared'
import { HOTEL_TEMPLATES, homeSpaces } from '../home-spaces'
import { baselineOffers, freeImagesLabel, FreeImagesShort, hotelProjectUsd, architecturalUsd, usdRange, OUTPUT_TIERS, photoSeconds, planLabel, plansSentence, tierList, usd, type OfferFacts } from '../offer'
import { pricingRelated } from '../shared'
import { px } from '../platform-specs'
import type { CostBills } from '@/core/content'

// /hospitality-photography (SEO plan agreed 2026-11-29 after the on-page coach review; keyword
// "hospitality photography"). English only, like /transparent-background: no Chinese keyword-map
// row. "hotel photography", "airbnb photography" and "hotel room photography" are H2 topics here,
// never pages of their own. The pictures are the home hotel block's own four real pairs
// (home-spaces.ts); nothing new, no customer photos.
//
// Platform rules (checked 2026-11-29): only Airbnb publishes figures we could read, in its hosting
// guide. Booking.com and Expedia keep theirs in partner help we did not read, so the page quotes
// nothing for them. No platform's page says AI photos are accepted, and this page never says so.
const brand = site.brand.name
const [, hd] = OUTPUT_TIERS
const AIRBNB = { minW: 1200, minH: 800, sizeMb: 10 } as const
const AIRBNB_URL = 'airbnb.com/resources/hosting-homes/a/how-to-take-great-listing-photos-307'
const bannerH = Math.round((hd.px * 9) / 16)
const [room, restaurant, terrace, lobby] = homeSpaces.items

const edits: EditCases = {
  heading: 'Hotel Photography Before and After: Rooms, Restaurants, Pools and Lobbies',
  intro: `Hotel photography usually means a booked day with a photographer. These four spaces were shot on a phone, and each template keeps the layout, the furniture and the view where they were: the light and the finish are what change, in about ${photoSeconds} seconds a photo.`,
  labels: homeSpaces.labels,
  items: [room, restaurant, terrace, lobby].map(({ title, change, before, after }) => ({ title, change, before, after })) as unknown as EditCases['items'],
}

// Airbnb's figures from its own guide; for the other two the page says where to look.
const sizes: FaqTable = {
  caption: 'Where the photo goes, what the platform says, and the size to pick',
  headers: ['Where', 'What the platform publishes', `Size to pick in ${brand}`],
  rows: [
    ['Airbnb', `Photos at least ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px, horizontal, up to about ${AIRBNB.sizeMb} MB (Airbnb hosting guide, checked November 2026)`, `Banner 16:9, ${hd.name}: ${px(hd.px)} × ${px(bannerH)} px`],
    ['Booking.com', "In the partner help for properties. We have not read it, so no figure is quoted here; check it before you upload.", 'Banner 16:9 or Rental 3:2'],
    ['Expedia Group', 'In Partner Central help for lodging. Same: no figure quoted here; check it before you upload.', 'Banner 16:9 or Rental 3:2'],
    ['Your own website', 'Your site builder sets the shape', 'Banner 16:9 for a wide hero'],
  ],
}

const copy = {
  slug: 'hospitality-photography',
  keyword: 'hospitality photography',
  label: 'Hospitality photography',
  module: 'image',
  title: `Hospitality Photography From a Phone Photo (2026) | ${brand}`,
  description: `Hospitality photography from the phone photo you already took: hotel rooms, lobbies and rental listings in better light, the layout kept. ${FreeImagesShort}.`,
  h1: 'Hospitality Photography From One Phone Photo, No Shoot Booked',
  subtitle: 'Rooms, lobbies, restaurants and pools shot on a phone, with better light and a cleaner finish. Nothing is added to the room.',
  answerBlock: `Hospitality photography covers the room, lobby, dining and pool photos a hotel, B&B or rental lists online. With ${brand} you upload one phone photo of each space, pick a hotel template, and download it in ${tierList}. The layout, furniture and view stay as shot; the light and finish improve. New users get ${freeImagesLabel}.`,
  hero: {
    before: withFirstFrame(room.before),
    after: room.after,
    caption: 'Your phone photo → a listing-ready room: the same bed, bench and window, in clear light',
    cta: { label: 'Upload photo', href: '/generate' },
  },
  facts: [
    {
      label: `Airbnb: ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px or More, Horizontal`,
      value: `Airbnb's hosting guide asks for photos of at least ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px, taken horizontally, and says files up to about ${AIRBNB.sizeMb} MB are fine. Banner 16:9 at ${hd.name} is ${px(hd.px)} × ${px(bannerH)} px.`,
    },
    {
      label: 'Booking.com and Expedia',
      value: "Both keep their photo requirements in partner help for property managers. We quote no figure for them; read their current rules before you upload.",
    },
    {
      label: 'The Room Stays the Room',
      value: `Guests book the room in the photo. ${brand} starts from your own phone photo and keeps the layout, the furniture and the view; the light and the finish change. It does not add a view, a pool or furniture that is not there.`,
    },
  ],
  headings: {
    facts: 'Hotel Room Photography: Photo Sizes for Hotels and Rentals',
    faq: 'Hospitality Photography FAQ',
    related: `More From ${brand}`,
  },
  landing: {
    factsNote: `Airbnb's figures are from its hosting guide (${AIRBNB_URL}), checked November 2026 (29 November). Platforms change their rules; check before you upload.`,
    edits,
    templates: {
      heading: 'Templates for Hotel Rooms, Lobbies, Restaurants and Pools',
      intro: 'Every template starts from your phone photo of the space and ends with a finished listing photo.',
      categoryKeys: [CATEGORY.spaces],
      // Not the home page's featured flag: the hotel templates show here only.
      source: 'category',
      // The generator opens on the Hotel Room template while it is live.
      defaultId: HOTEL_TEMPLATES.room,
    },
    compare: {
      heading: 'Airbnb Photography: Sizes for Listings, Booking Sites and Your Website',
      intro: `Airbnb photography follows the same steps as a hotel's: shoot the space on a phone, pick a template, export the size the platform asks for. ${brand} exports every size as a PNG. None of these platforms' pages says that AI photos are accepted, so the photo should show the room as it is, and you should read each platform's rules.`,
      table: sizes,
    },
  },
} as const

function hospitalityBills({ planFrom }: OfferFacts): CostBills {
  const plan = planFrom ? usd(planFrom.priceUsd) : 'Monthly plans unavailable'
  return {
    heading: `What Hospitality Photography Costs: Photographer vs ${brand}`,
    intro: 'Photos of the rooms, the lobby, the restaurant and the pool for one property. The same job, two bills.',
    photographer: {
      title: "A hotel photographer's quote",
      total: { amount: `${usdRange(hotelProjectUsd)}+`, when: 'a hotel photography project' },
      lines: [
        { label: 'Hotel project, per a hotel photographer', value: `${usdRange(hotelProjectUsd)}+` },
        { label: 'Architectural photographer, Thumbtack national average', value: usdRange(architecturalUsd) },
        { label: 'Booking, shoot, edits', value: 'days' },
      ],
      fine: 'Two published US ranges, checked November 2026 (29 November). The first is one hotel photographer\'s guide for a whole hotel; it gives no date or per-day figure. The second is Thumbtack\'s average for an architectural photographer, updated 28 October 2026; Thumbtack says these photographers shoot homes and businesses. We invent no midpoint. Your quotes will vary.',
      sources: [
        { label: 'Chris Leary Photography, hotel photography cost', href: 'https://chrisleary.photography/2026/04/hotel-photography-cost/' },
        { label: 'Thumbtack, architectural photography prices', href: 'https://www.thumbtack.com/p/architectural-photography-prices' },
      ],
    },
    site: {
      title: brand,
      total: { prefix: planFrom ? 'from' : '', amount: plan, suffix: planFrom ? '/month' : '', when: `about ${photoSeconds} seconds a photo` },
      lines: [
        { label: planLabel(planFrom), value: plan },
        { label: 'Start with', value: 'One phone photo per space' },
        { label: 'Make', value: 'Room, lobby, dining and pool photos for listings and your website' },
      ],
      fine: `Shoot each space on a phone in daylight; the template does the light and the finish. Start with ${freeImagesLabel}, no card needed.`,
    },
  }
}

export const makeHospitalityPhotography = (offers: OfferFacts) => defineContentPage({
  ...copy,
  costBills: hospitalityBills(offers),
  faq: [
    {
      question: 'How much does hotel photography cost?',
      answer: `One hotel photographer's published guide puts most hotel photography projects at ${usdRange(hotelProjectUsd)} or more, and Thumbtack's national average for an architectural photographer is ${usdRange(architecturalUsd)} (updated 28 October 2026; these photographers shoot homes and businesses), both checked November 2026. ${brand} makes a photo from your own phone shot in about ${photoSeconds} seconds. ${plansSentence(offers)}`,
    },
    {
      question: 'Can I use AI photos on Airbnb or Booking.com?',
      answer: `We cannot tell you that a platform accepts them: Airbnb's hosting guide does not mention AI photos, and we quote nothing for Booking.com or Expedia. ${brand} starts from your own photo and keeps the room as shot, changing the light and the finish, so the photo still shows the room guests get. Read each platform's current photo rules before you upload.`,
    },
    {
      question: 'What size should hotel room photos be?',
      answer: `Airbnb asks for at least ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px, horizontal. ${brand} exports PNG in ${tierList}; Banner 16:9 at ${hd.name} is ${px(hd.px)} × ${px(bannerH)} px. For Booking.com and Expedia, read their partner help.`,
    },
    {
      question: 'How do I take hotel room photos with my phone?',
      answer: 'Daylight, the phone held level, the camera at about chest height and the whole room in frame, with the bed made. Grey or flat light is fine: the template brightens it.',
      link: { href: '/', anchor: 'Try your phone photo in our image to image AI studio.' },
    },
    {
      question: 'Does it change my room or add things that are not there?',
      answer: `The layout, the furniture, the window and the view stay as you shot them. ${brand} changes the light and the finish, not what the room contains.`,
    },
  ],
  related: [
    { href: '/', anchor: 'AI image to image', note: 'The studio: templates for food, products, rooms, pets and art styles.' },
    { href: '/commercial-photography', anchor: 'Commercial photography', note: 'For shops and sellers who need studio product shots without a photographer.' },
    { href: '/ai-restaurant-menu', anchor: 'AI restaurant menu photos', note: 'For the hotel restaurant: menu and delivery-app photos from a phone shot.' },
    pricingRelated(offers),
  ],
})

export const hospitalityPhotography = makeHospitalityPhotography(baselineOffers)
