import { defineContentPage, type CostBills, type EditCases, type FaqTable } from '@/core/content'

import { site } from '../../../site.config'
import { CATEGORY, withFirstFrame } from '../../landing-shared'
import { HOTEL_TEMPLATES } from '../../home-spaces'
import { architecturalUsd, baselineOffers, hotelProjectUsd, photoSeconds, usd, usdRange, type OfferFacts } from '../../offer'
import { px } from '../../platform-specs'
import { zhHomeSpaces } from '../home-spaces'
import { planLabel, ZH_TIERS, zhFreeImages, zhPlansSentence, zhTierList } from '../offer'
import { zhPricingRelated } from '../shared'

// /zh/hospitality-photography (Owner 2026-12-03: every marketing page ships in both languages).
// Indexable with hreflang pairs to the English page since 2026-12-03 (Owner's call); its row in the
// Chinese keyword map (中文口径主词表) was added the same day (shotviva-docs#204). Keyword 酒店拍摄, chosen by
// how owners search (哥飞 keyword_volume gl=world, 2025-11~2026-10 average, read 2026-12-03):
// 酒店照片 170 is mostly guests looking at one hotel's pictures, 民宿照片 50 is an H2 here,
// 酒店拍摄 30, 酒店摄影 10. Written for hotel and 民宿 owners, not translated; the facts match the
// English page: the same four real pairs, Airbnb's own figures only, the same US price ranges.
const brand = site.brand.name
const [, hd] = ZH_TIERS
const AIRBNB = { minW: 1200, minH: 800, sizeMb: 10 } as const
const bannerH = Math.round(((hd?.px ?? 0) * 9) / 16)
const [room, restaurant, terrace, lobby] = zhHomeSpaces.items

const edits: EditCases = {
  heading: '酒店照片修图前后对比：客房、餐厅、泳池和大堂',
  intro: `酒店拍摄通常要约摄影师、等档期、再等修图。下面四个空间都是手机拍的，模板只调光线和质感，房间布局、家具和窗外景色都留在原位，每张 ${photoSeconds} 秒左右。`,
  labels: zhHomeSpaces.labels,
  items: [room, restaurant, terrace, lobby].map(({ title, change, before, after }) => ({ title, change, before, after })) as unknown as EditCases['items'],
}

// 只引用 Airbnb 自己公开的数字；另外两家只说去哪里查。
const sizes: FaqTable = {
  caption: '照片用在哪里、平台怎么要求、生成时选哪个尺寸',
  headers: ['用在哪里', '平台公开的要求', `在 ${brand} 里选`],
  rows: [
    ['Airbnb', `至少 ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px，横拍，文件大约 ${AIRBNB.sizeMb} MB 以内（Airbnb 房东指南，2026 年 11 月核对）`, `横幅 16:9，${hd?.name ?? ''}：${px(hd?.px ?? 0)} × ${px(bannerH)} px`],
    ['Booking.com', '写在面向住宿方的合作伙伴帮助里。我们没有读到原文，这里不写数字，上传前请自己核对。', '横幅 16:9 或房源 3:2'],
    ['Expedia', '写在 Partner Central 的住宿帮助里。同样不写数字，上传前请自己核对。', '横幅 16:9 或房源 3:2'],
    ['酒店官网', '由建站工具决定图片比例', '首屏大图用横幅 16:9'],
  ],
}

const copy = {
  slug: 'hospitality-photography',
  keyword: '酒店拍摄',
  label: '酒店民宿拍摄',
  module: 'image',
  title: `酒店拍摄不用约摄影师：手机照出房源图（2026） | ${brand}`,
  description: `酒店拍摄用手机照就能做：客房、大堂、餐厅和泳池换上干净的光线，房间布局不变。新用户送 ${zhFreeImages}。`,
  h1: '酒店拍摄：手机拍一张，不用约摄影师',
  subtitle: '客房、大堂、餐厅和泳池的手机照，光线更通透、画面更干净，房间里不会多出任何东西。',
  answerBlock: `酒店拍摄，就是给客房、大堂、餐厅和泳池拍上架用的照片。在 ${brand} 上传每个空间的一张手机照，选一个酒店模板，即可下载 ${zhTierList} 的成图。房间布局、家具和窗外景色保持原样，只把光线和质感调好。通用 AI 工具整张重画，常常多出没有的家具和景色。新用户赠送 ${zhFreeImages}。`,
  hero: {
    before: withFirstFrame(room.before),
    after: room.after,
    caption: '你的手机照片 → 能上架的客房图：还是这张床、这条床尾凳和这扇窗，光线更通透',
    cta: { label: '上传照片', href: '/generate' },
  },
  facts: [
    {
      label: `Airbnb：横拍，至少 ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px`,
      value: `Airbnb 的房东指南要求照片至少 ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px、横向拍摄，文件大约 ${AIRBNB.sizeMb} MB 以内都可以。横幅 16:9 选择${hd?.name ?? ''}时为 ${px(hd?.px ?? 0)} × ${px(bannerH)} px。`,
    },
    {
      label: 'Booking.com 和 Expedia',
      value: '两家的照片要求都写在面向住宿方的合作伙伴帮助里。这里不引用数字，上传前请阅读它们当前的规定。',
    },
    {
      label: '房间还是那间房',
      value: `客人订的是照片里的房间。${brand} 在你自己拍的手机照上修改，房间布局、家具和窗外景色都不变，只调整光线和质感；不会凭空加上海景、泳池或家具。`,
    },
  ],
  headings: {
    facts: '酒店客房照片尺寸：酒店和民宿各平台要求',
    faq: '酒店拍摄常见问题',
    related: `${brand} 的其他页面`,
  },
  landing: {
    factsNote: `Airbnb 的数字来自它的房东指南（英文版页面的说明里有原文网址），2026 年 11 月 29 日核对。平台规则会变，上传前请再确认。`,
    edits,
    templates: {
      heading: '酒店模板：客房、大堂、餐厅和泳池',
      intro: '每个模板都从你拍的空间手机照开始，生成一张可以直接上架的房源图。',
      categoryKeys: [CATEGORY.spaces],
      // 和英文页一样：酒店模板只在这里按分类展示，不看首页的精选标记。
      source: 'category',
      // 「酒店客房渲染」模板上线期间，生成器默认打开它。
      defaultId: HOTEL_TEMPLATES.room,
    },
    compare: {
      heading: '民宿照片怎么做：房源平台和官网的尺寸',
      intro: `民宿照片和酒店照片做法一样：用手机拍下空间，选模板，按平台要求导出尺寸。${brand} 所有尺寸都导出 PNG。这些平台的页面都没有写明接受 AI 照片，所以照片要如实展示房间，上传前请阅读各平台的规定。`,
      table: sizes,
    },
  },
} as const

function hospitalityBills({ planFrom }: OfferFacts): CostBills {
  const plan = planFrom ? usd(planFrom.priceUsd) : '暂无月付套餐'
  return {
    heading: `酒店拍摄要花多少钱：请摄影师和用 ${brand} 对比`,
    intro: '以一家酒店的客房、大堂、餐厅和泳池照片为例，同样的活，两种花法。',
    photographer: {
      title: '酒店摄影师报价',
      total: { amount: `${usdRange(hotelProjectUsd)}+`, when: '一个酒店拍摄项目' },
      lines: [
        { label: '酒店拍摄项目（一位酒店摄影师的公开报价）', value: `${usdRange(hotelProjectUsd)}+` },
        { label: '建筑摄影师，Thumbtack 全美均价', value: usdRange(architecturalUsd) },
        { label: '预约、拍摄、修图', value: '几天' },
      ],
      fine: '两个美国公开价格区间，2026 年 11 月 29 日核对。第一个来自一位酒店摄影师的报价指南，针对整家酒店，没有写日期，也没有按天的价格。第二个是 Thumbtack 的建筑摄影师均价，2026 年 10 月 28 日更新；Thumbtack 说这类摄影师拍住宅和商业空间。我们不自行估算中间值，实际报价因人而异。',
      sources: [
        { label: 'Chris Leary Photography：酒店拍摄价格', href: 'https://chrisleary.photography/2026/04/hotel-photography-cost/' },
        { label: 'Thumbtack：建筑摄影价格', href: 'https://www.thumbtack.com/p/architectural-photography-prices' },
      ],
    },
    site: {
      title: brand,
      total: { amount: plan, suffix: planFrom ? '/月起' : '', when: `每张 ${photoSeconds} 秒左右` },
      lines: [
        { label: planLabel(planFrom), value: plan },
        { label: '准备原图', value: '每个空间一张手机照' },
        { label: '可做成', value: '房源平台和官网用的客房、大堂、餐厅和泳池图' },
      ],
      fine: `白天用手机把每个空间拍一张，光线和质感交给模板。先用 ${zhFreeImages}试试，不用绑卡。`,
    },
  }
}

export const makeZhHospitalityPhotography = (offers: OfferFacts) => defineContentPage({
  ...copy,
  costBills: hospitalityBills(offers),
  faq: [
    {
      question: '酒店拍摄一般多少钱？',
      answer: `按美国的公开报价，一位酒店摄影师的指南写明大多数酒店拍摄项目在 ${usdRange(hotelProjectUsd)} 或更高；Thumbtack 的建筑摄影师全美均价是 ${usdRange(architecturalUsd)}（2026 年 10 月 28 日更新，这类摄影师拍住宅和商业空间），两者都在 2026 年 11 月核对。${brand} 用你自己的手机照，大约 ${photoSeconds} 秒做好一张。${zhPlansSentence(offers)}`,
    },
    {
      question: 'Airbnb 和 Booking.com 能用 AI 照片吗？',
      answer: `我们没法替平台回答：Airbnb 的房东指南没有提到 AI 照片，Booking.com 和 Expedia 的规定我们也不引用。${brand} 从你自己拍的照片开始，房间保持原样，只调整光线和质感，所以照片里还是客人入住的那间房。上传前请阅读各平台当前的照片规定。`,
    },
    {
      question: '酒店客房照片要多大尺寸？',
      answer: `Airbnb 要求至少 ${px(AIRBNB.minW)} × ${px(AIRBNB.minH)} px、横拍。${brand} 导出 PNG，可选 ${zhTierList}；横幅 16:9 选择${hd?.name ?? ''}时为 ${px(hd?.px ?? 0)} × ${px(bannerH)} px。Booking.com 和 Expedia 请看它们的合作伙伴帮助。`,
    },
    {
      question: '用手机怎么拍酒店客房？',
      answer: '用手机拍客房，最好在白天拍，手机端平，镜头放在胸口高度，把整个房间拍进画面，床铺好。天气阴、光线发灰都没关系，模板会把画面提亮。',
      link: { href: '/', anchor: '用 AI改图 试试你的手机照片。' },
    },
    {
      question: '会改动房间，或者加上本来没有的东西吗？',
      answer: `${brand} 不会改动房间，也不会加东西：房间布局、家具、窗户和窗外景色都保持你拍的样子，只改光线和质感。`,
    },
  ],
  related: [
    { href: '/', anchor: 'AI改图', note: '全部模板，按餐饮、商品、美妆、房间、宠物和画风分类。' },
    { href: '/commercial-photography', anchor: '商业摄影', note: '网店卖家无需聘请摄影师，也能做出专业级商品图。' },
    { href: '/ai-restaurant-menu', anchor: 'AI菜单配图', note: '酒店餐厅也用得上：手机拍的菜品照直接做成菜单和外卖图。' },
    zhPricingRelated(brand, offers),
  ],
})

export const zhHospitalityPhotography = makeZhHospitalityPhotography(baselineOffers)
