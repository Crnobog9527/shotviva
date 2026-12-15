import { TIER_LIMITS } from '@/core/billing/tier-limits'
import { MAX_BATCH_TEMPLATES } from '@/core/jobs/batch/limits'

import { baselineOffers, planLabel, plansSentence, type OfferFacts } from '../offer'
import { defineContentPage, type CostBills, type EditCases, type ShootDemo } from '@/core/content'

import { site } from '../../site.config'
import { caseImage, CATEGORY, sizeCountWord, withFirstFrame } from '../landing-shared'
import {
  foodShootUsd,
  freeImagesLabel,
  FreeImagesShort,
  MENU_DISHES,
  OUTPUT_TIERS,
  photoSeconds,
  tierList,
  usd,
  usdRange,
} from '../offer'
import { PLATFORM_SPECS, PLATFORM_SPECS_CHECKED, px } from '../platform-specs'

// /ai-restaurant-menu (建站规格 §4 第一批: "工具页 + 菜单模板 + 尺寸事实", keyword "ai restaurant
// menu"; a vertical page, so "restaurant" may sit in its Title and H1). Layout from the v3-b
// landing comp (T44). Delivery-app figures: platform-specs.ts; the food photographer's rate:
// site.config. None of the three apps' help pages says anything about AI photos, so the page
// claims nothing either way: it says the photo is of the dish you serve.
const brand = site.brand.name
const [, hd] = OUTPUT_TIERS
const { doordash, uberEats, grubhub } = PLATFORM_SPECS

function menuBills({ planFrom }: OfferFacts): CostBills {
  const plan = planFrom ? usd(planFrom.priceUsd) : 'Monthly plans unavailable'
  return {
    heading: `How Much Do Menu Photos Cost: Food Photographer vs ${brand}?`,
    // Answer first (SEO request #08); the plan price stays on the bill, not here.
    intro: `A food photographer charges about ${usdRange(foodShootUsd)} a session to shoot ${MENU_DISHES} dishes for a menu and a delivery app; ${brand} makes each one from your phone photo in about ${photoSeconds} seconds.`,
    photographer: {
      title: "A food photographer's quote",
      total: { amount: usdRange(foodShootUsd), when: 'one shoot, plus edits' },
      lines: [
        { label: 'Food photography session', value: usdRange(foodShootUsd) },
        { label: 'Styling, props, licensing', value: 'often extra' },
        { label: 'Booking, shoot, edits', value: 'days' },
      ],
      fine: `Published US food photography rates, 2025–2026 (PricingLink, FoodShot): about ${usdRange(foodShootUsd)} a session; styling, props and licensing often cost extra. Your quotes will vary.`,
    },
    site: {
      title: brand,
      total: { prefix: planFrom ? 'from' : '', amount: plan, suffix: planFrom ? '/month' : '', when: `about ${photoSeconds} seconds a photo` },
      lines: [
        { label: planLabel(planFrom), value: plan },
        { label: 'Start with', value: 'One phone photo per dish' },
        { label: 'Make', value: 'Menu photos, delivery listings and promo posters' },
      ],
      fine: `Shoot each dish on the pass with a phone; the template does the light and the styling. Start with ${freeImagesLabel}, no card needed.`,
    },
  }
}

// The hero (Owner 2026-11-25: Western dishes on the English pages): the Rustic Board template's
// own cover pair, a sirloin plate shot on the kitchen pass and the same plate on a wooden board.
const steakPhone = caseImage('menu-steak-phone', 'Real phone photo: sliced sirloin steak with fries and asparagus on a white plate on a steel kitchen pass, plate stacks and squeeze bottles behind')
const steakBoard = caseImage('menu-steak-board-v2', 'Real example: the same sliced sirloin, fries and asparagus on the same white plate on a dark wooden board, warm side light, herbs and a fork beside it')

// One dish through three looks (Owner 2026-11-25: a three-star wagyu course on the English page).
// The plate stays as served; the surface, the light and the service change.
const shoot: ShootDemo = {
  heading: { lead: 'One phone photo of a dish → ', emphasis: 'a full menu shoot' },
  intro: 'A5 wagyu striploin, shot on the kitchen pass during service. Three finished pictures, the same plate in every one: the two seared slices, the potato tuile, the jus pearls, the black garlic dots.',
  phone: {
    image: caseImage('menu-finesteak-phone', 'Real phone photo: two seared slices of A5 wagyu with a potato tuile, jus pearls and black garlic dots on a stoneware plate on a steel kitchen pass'),
    file: 'IMG_2706.jpg',
    caption: 'Real phone photo. Steel pass, flat kitchen light, a cloth at the edge.',
  },
  arrow: 'Three looks, same dish',
  results: [
    {
      image: caseImage('menu-finesteak-hero', 'Real example: the same wagyu plate on dark honed stone, soft window light from the left'),
      title: 'Menu hero',
      template: 'Dark stone, soft window light',
    },
    {
      image: caseImage('menu-finesteak-pour', 'Real example: jus poured from a small copper saucier onto the same wagyu plate, the stream caught mid-air'),
      title: 'Sauce service',
      template: 'Jus poured at the table',
    },
    {
      image: caseImage('menu-finesteak-poster-en', 'Real example: a tasting-menu card of the same plate on dark stone, headed Tasting Menu, Sixth Course, A5 Wagyu Striploin'),
      title: 'Menu poster',
      template: 'Course name, one line and the price',
    },
  ],
}

// Gefei SEO review 2026-11-29: the page keeps "ai restaurant menu" as its keyword and takes the
// menu photography searches in its own H2 (not "ai food photography", which the keyword map keeps
// for /ai-food-photography). Two Western cases, each a real phone photo and its result.
const menuCases: EditCases = {
  heading: 'Menu Photography for Restaurants: From Phone Photo to Menu-Ready Image',
  intro: `Menu photography for restaurants can start from the phone photo you take on the pass, with no photographer booked. With ${brand} the dish stays as you plate it, and the template sets the light, the surface and the mood in about ${photoSeconds} seconds.`,
  labels: { before: 'Real phone photo', after: 'Real example', reference: 'Real phone photo' },
  items: [
    {
      title: 'Spaghetti carbonara',
      change: 'A steel kitchen pass under flat light becomes a dark table in warm side light; the pasta, the pancetta, the cheese and the bowl stay.',
      before: { ...caseImage('menu-carbonara-phone', 'Real phone photo: spaghetti carbonara in a white pasta bowl on a steel kitchen pass, flat kitchen light'), width: 880, height: 1100 },
      after: { ...caseImage('menu-carbonara-board', 'Real example: the same carbonara in the same bowl on a dark table in warm side light'), width: 880, height: 1100 },
    },
    {
      title: 'Strawberry matcha latte',
      change: 'A hand-held shot behind the counter becomes a studio photo on a terrazzo counter; the drink and its three layers stay.',
      before: caseImage('drink-ref', 'Real phone photo: a strawberry matcha latte held up behind a café counter'),
      after: caseImage('drink-after', 'Real example: the same strawberry matcha latte on a terrazzo counter against a peach backdrop, strawberries and matcha powder beside it'),
    },
  ],
}

// A new photo goes to the apps and the website; the printed menu does not change. Every app reviews
// new uploads, so the page says to check the rules, never that a photo will pass. Its size table
// moved into the page's one size table (SEO request #08): the section keeps its H2 and paragraph.
const reprint = {
  heading: 'Editing a Menu Photo Without Reprinting the Menu',
  intro: `A better dish photo can replace the old one in your delivery apps and on your website without reprinting the menu. DoorDash food photography, Uber Eats and Grubhub each ask for a different shape and size, and each app reviews new uploads, so check its current rules before you upload. The size each app needs, and the size to pick in ${brand}, are in the size table above.`,
}

// The page's one size table (SEO request #08): every delivery-app figure appears here once; the
// fact cards below it explain the rules without repeating the numbers.
const sizes = {
  intro: `DoorDash needs landscape ${doordash.ratio} photos of at least ${px(doordash.minW)} × ${px(doordash.minH)} px, Uber Eats ${uberEats.ratio} at ${px(uberEats.minW)} × ${px(uberEats.minH)} px or more, and Grubhub a square of at least ${px(grubhub.minPx)} × ${px(grubhub.minPx)} px. ${brand} exports every size below as a PNG in ${tierList}.`,
  table: {
    caption: `Menu photo sizes by app, from each app's merchant help page, checked ${PLATFORM_SPECS_CHECKED.en}`,
    headers: ['Where', 'Shape', 'Minimum pixels', `Size to pick in ${brand}`],
    rows: [
      ['DoorDash', `Landscape ${doordash.ratio}`, `${px(doordash.minW)} × ${px(doordash.minH)} px`, 'Banner 16:9'],
      ['Uber Eats', uberEats.ratio, `${px(uberEats.minW)} × ${px(uberEats.minH)} px`, 'Rental 3:2'],
      ['Grubhub', 'Square', `${px(grubhub.minPx)} × ${px(grubhub.minPx)} px`, 'Listing 1:1'],
      ['Printed menu and Instagram', '4:5 or square', 'None set', 'Post 4:5 or Listing 1:1'],
    ],
  },
} as const

// Question, answer, three steps (SEO request #08; HowTo structured data). Template names as live.
const steps = {
  heading: 'How Do I Turn a Phone Photo Into a Menu Photo?',
  answer: `Upload one phone photo of the dish, pick a menu template and download the size your delivery app needs, in about ${photoSeconds} seconds a photo.`,
  items: [
    'Shoot the plated dish with your phone, as you serve it.',
    'Upload it and pick Delivery Menu Photo, Moody Dining or Promo Poster.',
    'Download Banner 16:9 for DoorDash, Rental 3:2 for Uber Eats or Listing 1:1 for Grubhub.',
  ],
} as const

const copy = {
  slug: 'ai-restaurant-menu',
  keyword: 'ai restaurant menu',
  label: 'AI restaurant menu photos',
  module: 'image',
  title: `AI Restaurant Menu Photos From Your Phone (2026) | ${brand}`,
  description: `AI restaurant menu photos from the dish photo you already took: delivery-app, menu and promo shots with the plate kept as served. ${FreeImagesShort}.`,
  h1: 'AI Restaurant Menu Photos From One Phone Shot',
  subtitle: 'Your real phone photo of a dish you serve, with new light and a new setting. No dish is invented.',
  answerBlock: `AI restaurant menu photos start from your own photo of a dish you serve: the food stays as served; only the light, the setting and sometimes the plate change. With ${brand} you upload one phone photo, pick Delivery Menu Photo, Moody Dining or Promo Poster, and download it in ${tierList}. New users get ${freeImagesLabel}.`,
  hero: {
    before: withFirstFrame(steakPhone),
    after: steakBoard,
    caption: 'Your phone photo → a menu hero: the same steak, a new table and light',
    cta: { label: 'Upload photo', href: '/generate' },
  },
  facts: [
    {
      label: 'DoorDash Banner Photos',
      value: `DoorDash asks for landscape photos that show the actual item served. Pick Banner 16:9 at ${hd.name} or larger to clear its minimum size.`,
    },
    {
      label: 'Uber Eats and Grubhub Listings',
      value: `Uber Eats wants one item per photo in a slightly wide frame; Grubhub uses square photos. Rental 3:2 suits Uber Eats, Listing 1:1 suits Grubhub; all ${sizeCountWord} sizes are PNG.`,
    },
    {
      label: 'The Dish Stays the Dish',
      value: `Delivery apps want photos of the food you actually serve. ${brand} starts from your own phone photo and changes the plate or bowl, the light and the setting, not the food.`,
    },
  ],
  headings: {
    facts: 'What Size Should Menu Photos Be for DoorDash, Uber Eats and Grubhub?',
    faq: 'AI Restaurant Menu Photo FAQ',
    related: `More From ${brand}`,
  },
  landing: {
    factsNote: `From the apps' own merchant help pages (DoorDash, Uber Eats, Grubhub), checked ${PLATFORM_SPECS_CHECKED.en}. Apps change their rules; check before you upload.`,
    steps,
    factsTable: sizes,
    shoot,
    edits: menuCases,
    templates: {
      heading: 'Menu Photo Templates for Delivery Apps, Menus and Posters',
      intro: `Every template starts from your phone photo of the dish and ends with a menu-ready photo.`,
      categoryKeys: [CATEGORY.food],
    },
    compare: reprint,
  },
} as const

export const makeAiRestaurantMenu = (offers: OfferFacts) => defineContentPage({
  ...copy,
  costBills: menuBills(offers),
  // In the builder so the price answer reads the live plans (03-S3: a starting price per page).
  faq: [
    {
      question: 'Can I use AI photos on my delivery-app menu?',
      // Answer first (SEO request #08) without claiming an app allows AI photos: none of their help
      // pages mentions AI, so the answer states the rule they do publish.
      answer: `Delivery apps' photo rules ask for the dish you actually serve and do not mention AI, so an edit of your own photo of that dish fits the rule they publish. ${brand} starts from your own phone photo and keeps the food as served, changing the plate or bowl, the light and the setting, so the photo is still of your food. Check your app's current photo rules before you upload.`,
      // SEO request #07: a body link to the transparent background page with its keyword.
      link: { href: '/transparent-background', anchor: 'Need a dish cut out on white for a delivery app? Try the transparent background maker.' },
    },
    {
      question: 'What size should restaurant menu photos be?',
      answer: `DoorDash wants landscape ${doordash.ratio} at ${px(doordash.minW)} × ${px(doordash.minH)} px or more, Uber Eats ${uberEats.ratio}, Grubhub square. Printed menus and Instagram use 4:5 or 1:1. ${brand} exports PNG in ${tierList}, in ${sizeCountWord} sizes.`,
      link: { href: '/blog/how-to-photograph-food', anchor: 'Before you upload: how to photograph food with your phone.' },
    },
    {
      question: 'How much does a food photographer cost?',
      answer: `Published US rates are about ${usdRange(foodShootUsd)} a session, with styling, props and licensing often billed on top. ${brand} makes a menu photo from your phone shot in about ${photoSeconds} seconds. ${plansSentence(offers)}`,
    },
    {
      question: 'Do I need to write prompts?',
      answer: `${brand} needs no prompts: pick Delivery Menu Photo, Moody Dining or Promo Poster and the template carries the light and the styling. One optional line, "Anything to change?", takes a note like "keep the chilli oil visible".`,
      link: { href: '/', anchor: 'See every template in our image to image AI studio.' },
    },
    {
      question: 'Can it make the whole menu?',
      answer: `${brand} makes the photos for your menu, not the menu layout. Pro takes up to ${TIER_LIMITS.pro.batchMax} dish photos in one batch and Max up to ${TIER_LIMITS.max.batchMax} results from up to ${MAX_BATCH_TEMPLATES} templates, so a 40-dish menu is two batches on Max with the same template. Poster templates take your headline, dish names and prices before they generate; the result is one finished image, not an editable design file, so place the photos in your own menu layout.`,
      link: { href: '/hospitality-photography', anchor: 'Photographing a hotel restaurant or a banquet room? See hospitality photography.' },
    },
  ],
  related: [
    { href: '/', anchor: 'AI image to image', note: 'The studio: templates for food, products, rooms, pets and art styles.' },
    { href: '/commercial-photography', anchor: 'Commercial photography', note: 'For shops and sellers who need studio product shots without a photographer.' },
    { href: '/image-to-image-generator', anchor: 'Image to image generator', note: 'For anyone who wants to see how image to image works on a photo.' },
    // SEO request #06: the phone food photography guide closes the block instead of Pricing,
    // which the page still links from the top bar and the announcement bar.
    { href: '/blog/how-to-photograph-food', anchor: 'How to photograph food', note: 'For restaurants shooting dishes on a phone: light, angles and plates before you upload.' },
  ],
})

export const aiRestaurantMenu = makeAiRestaurantMenu(baselineOffers)
