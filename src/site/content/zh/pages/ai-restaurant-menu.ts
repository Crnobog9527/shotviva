import { TIER_LIMITS } from '@/core/billing/tier-limits'
import { MAX_BATCH_TEMPLATES } from '@/core/jobs/batch/limits'

import { baselineOffers, type OfferFacts } from '../../offer'
import { defineContentPage, type CostBills, type ShootDemo } from '@/core/content'

import { site } from '../../../site.config'
import { caseImage, CATEGORY, SIZE_COUNT, withFirstFrame } from '../../landing-shared'
import { foodShootUsd, MENU_DISHES, photoSeconds, usd, usdRange } from '../../offer'
import { PLATFORM_SPECS, PLATFORM_SPECS_CHECKED, px } from '../../platform-specs'
import { planLabel, ZH_TIERS, zhFreeImages, zhPlansSentence, zhTierList, zhTierNames } from '../offer'

// /zh/ai-restaurant-menu (T44, ARCHITECTURE §17): noindex (中文口径主词表: 「暂不建」, keyword
// ai菜单). For restaurant owners who put dishes on delivery apps; the US apps' figures are kept
// because they are what the page is about. Same prices as the English page, in US dollars.
const brand = site.brand.name
const [, hd] = ZH_TIERS
const { doordash, uberEats, grubhub } = PLATFORM_SPECS

function menuBills({ planFrom }: OfferFacts): CostBills {
  const plan = planFrom ? usd(planFrom.priceUsd) : '暂无月付套餐'
  return {
    heading: `菜单配图要花多少钱？请美食摄影师和用 ${brand} 对比`,
    // 第一句直接给答案（SEO 需求单 #08）；套餐价只在账单卡里。
    intro: `给 ${MENU_DISHES} 道菜拍菜单和外卖平台配图，请美食摄影师一次大约 ${usdRange(foodShootUsd)}；用 ${brand}，每道菜一张手机照，每张 ${photoSeconds} 秒左右做好。`,
    photographer: {
      title: '美食摄影师报价',
      total: { amount: usdRange(foodShootUsd), when: '拍一次，另加修图' },
      lines: [
        { label: '一次美食拍摄', value: usdRange(foodShootUsd) },
        { label: '造型、道具、授权', value: '常常另算' },
        { label: '预约、拍摄、修图', value: '几天' },
      ],
      fine: `美国 2025～2026 年公开的美食拍摄价格（PricingLink、FoodShot）：每次大约 ${usdRange(foodShootUsd)}；造型、道具和图片授权常常另外收费。实际报价因人而异。`,
    },
    site: {
      title: brand,
      total: { amount: plan, suffix: planFrom ? '/月起' : '', when: `每张 ${photoSeconds} 秒左右` },
      lines: [
        { label: planLabel(planFrom), value: plan },
        { label: '准备原图', value: '每道菜一张手机照' },
        { label: '可做成', value: '菜单图、外卖图、促销海报' },
      ],
      fine: `每道菜在出菜口用手机拍一张，光线和造型交给模板。先用 ${zhFreeImages}试试，不用绑卡。`,
    },
  }
}

const fishPhone = caseImage('menu-fish-phone', '真实手机照：白色搪瓷大碗装的酸菜鱼放在后厨不锈钢出菜口，顶灯偏绿')
const fishDark = caseImage('menu-fish-dark', '真实案例：同一份酸菜鱼重新装进白瓷碗，放在深色原木上，暖色侧光，热气升起')

// 一道菜做成三种成图：菜不变，换碗、换场景、换光。
const shoot: ShootDemo = {
  heading: { lead: '一张菜品手机照 → ', emphasis: '一整套菜单大片' },
  intro: '在后厨出菜口随手拍的一盆鲜椒牛蛙，做出三张成图，牛蛙、青红鲜椒和青花椒都保持原样。',
  phone: {
    image: caseImage('menu-frog-phone', '真实手机照：不锈钢盆装的鲜椒牛蛙放在后厨台面上，日光灯，后面是单据和碗'),
    file: 'IMG_2706.jpg',
    caption: '真实手机照。日光灯、不锈钢盆，后面还挂着单据。',
  },
  arrow: '三种出图，同一道菜',
  results: [
    {
      image: caseImage('menu-frog-dark', '真实案例：同一道牛蛙装进炭灰石碗，放在石板上，暗色手绘背景，暖色侧光'),
      title: '菜单主图',
      template: '暗调布景，侧逆光',
    },
    {
      image: caseImage('menu-frog-pour', '真实案例：白瓷壶往白碗里的同一道菜浇热油，下面垫原木，热气定格在空中'),
      title: '热油泼椒',
      template: '热油现浇，热气定格',
    },
    {
      image: caseImage('menu-frog-poster-zh', '真实案例：同一道菜做成菜单海报，暖棕背景，标题是主厨招牌、鲜椒牛蛙'),
      title: '菜单海报',
      template: '菜名、一句介绍和价格',
    },
  ],
}

// 全页唯一一张尺寸表（SEO 需求单 #08）：外卖平台的数字只在这里出现一次，下面的卡片只讲规则。
const sizes = {
  intro: `DoorDash 要横版 ${doordash.ratio}、至少 ${px(doordash.minW)} × ${px(doordash.minH)} px，Uber Eats 要 ${uberEats.ratio}、至少 ${px(uberEats.minW)} × ${px(uberEats.minH)} px，Grubhub 要方图、至少 ${px(grubhub.minPx)} × ${px(grubhub.minPx)} px。${brand} 下表每种尺寸都导出 PNG，分 ${zhTierNames} 三档。`,
  table: {
    caption: `各外卖平台的菜单图尺寸，来自各平台商家帮助页面，${PLATFORM_SPECS_CHECKED.zh}核对`,
    headers: ['用在哪', '比例', '最小像素', `在 ${brand} 里选`],
    rows: [
      ['DoorDash', `横版 ${doordash.ratio}`, `${px(doordash.minW)} × ${px(doordash.minH)} px`, '横幅 16:9'],
      ['Uber Eats', uberEats.ratio, `${px(uberEats.minW)} × ${px(uberEats.minH)} px`, '房源 3:2'],
      ['Grubhub', '方图', `${px(grubhub.minPx)} × ${px(grubhub.minPx)} px`, '商品主图 1:1'],
      ['印刷菜单和社交媒体', '4:5 或方图', '无要求', '帖子 4:5 或商品主图 1:1'],
    ],
  },
} as const

// 问题、答案、三步（SEO 需求单 #08，同时输出 HowTo 结构化数据）。模板名按线上中文名。
const steps = {
  heading: '手机拍的菜品照怎么变成菜单图？',
  answer: `上传一张菜品手机照，选一个菜单模板，下载外卖平台要的尺寸，一张约 ${photoSeconds} 秒。`,
  items: [
    '用手机拍下出餐时的整盘菜。',
    '上传后选「外卖菜单图」「氛围美食图」或「促销海报」。',
    'DoorDash 选横幅 16:9、Uber Eats 选房源 3:2、Grubhub 选商品主图 1:1，下载即可。',
  ],
} as const

const copy = {
  slug: 'ai-restaurant-menu',
  keyword: 'ai菜单',
  label: 'AI菜单配图',
  module: 'image',
  title: `AI菜单配图：手机拍的菜直接做成外卖图（2026） | ${brand}`,
  description: `AI菜单配图：用你已经拍好的菜品照片，做成菜单、外卖平台和促销图，盘里的菜保持原样。新用户送 ${zhFreeImages}。`,
  h1: 'AI菜单配图：手机拍一张，菜单图就有了',
  subtitle: '用你自己拍的菜品照片，更换器皿、光线和环境，不会生成店里没有的菜。',
  answerBlock: `AI菜单配图，一键将你手机里随手拍的菜品图变成专业的美食大片，菜品始终是你实际出餐的那一道，无需担心走样或变形。在 ${brand} 上传一张手机照片，选择「外卖菜单图」「氛围美食图」或「促销海报」模板，即可下载 ${zhTierList} 的成图。新用户赠送 ${zhFreeImages}。`,
  // The static fish is the fallback; the first screen is 剁椒鱼头's live covers (landing.liveHero).
  hero: {
    before: withFirstFrame(fishPhone),
    after: fishDark,
    caption: '你的手机照片 → 菜单主图：还是这份鱼，换了碗和布景',
    cta: { label: '上传照片', href: '/generate' },
  },
  facts: [
    {
      label: 'DoorDash 横幅图',
      value: `DoorDash 要横版图，而且必须是实际出餐的那道菜。选横幅 16:9、${hd?.name ?? ''}或更大一档，就能达到它的最小尺寸。`,
    },
    {
      label: 'Uber Eats 和 Grubhub 商品图',
      value: `Uber Eats 要略宽的横图，一张图只放一道菜；Grubhub 用方图。房源 3:2 适合 Uber Eats，商品主图 1:1 适合 Grubhub；${SIZE_COUNT} 种尺寸都导出 PNG。`,
    },
    {
      label: '菜还是那道菜',
      value: `外卖平台要的是你实际卖的菜。${brand} 在你拍的原图上修改，只更换器皿、光线和背景，菜品本身不变。`,
    },
  ],
  headings: {
    facts: 'DoorDash、Uber Eats、Grubhub 的菜单图要多大？',
    faq: 'AI菜单配图常见问题',
    related: `${brand} 的其他页面`,
  },
  landing: {
    // Owner 2026-11-25: the first screen follows the 剁椒鱼头 template's covers in admin.
    liveHero: {
      templateId: 'cn-rattan-fishhead-basket',
      phone: '真实手机照：后厨不锈钢台面上，白盘里的剁椒鱼头，铺满红剁椒和葱花',
      ai: '真实案例：同一盘剁椒鱼头放在竹编垫上，旁边几个小碟，热气升起，暖色侧光',
      caption: '你的手机照片 → 菜单主图：还是这盘剁椒鱼头，换了布景和光线',
    },
    factsNote: `以上来自各外卖平台自己的商家帮助页面（DoorDash、Uber Eats、Grubhub），${PLATFORM_SPECS_CHECKED.zh}核对。平台规则会变，上传前请再确认。`,
    steps,
    factsTable: sizes,
    shoot,
    templates: {
      heading: '菜单配图模板：外卖平台、菜单和海报',
      intro: '上传一张菜品手机照，选中模板，点生成，即可得到能直接上菜单的美食大片。',
      categoryKeys: [CATEGORY.food],
    },
  },
} as const

export const makeZhAiRestaurantMenu = (offers: OfferFacts) => defineContentPage({
  ...copy,
  costBills: menuBills(offers),
  faq: [
    {
      question: '外卖平台的菜单能用 AI 图吗？',
      answer: `外卖平台的菜单可以用 AI 图，前提是图里是你实际出餐的菜。${brand} 在你自己拍的照片上修改，菜品保持不变，只更换器皿、光线和背景，所以图里始终是你的菜。上传前请确认平台最新的图片规定。`,
    },
    {
      question: '菜单图片要多大尺寸？',
      answer: `DoorDash 要横版 ${doordash.ratio}、至少 ${px(doordash.minW)} × ${px(doordash.minH)} px，Uber Eats 是 ${uberEats.ratio}，Grubhub 用方图。印刷菜单和社交媒体常用 4:5 或 1:1。${brand} 导出 PNG，分 ${zhTierNames} 三档，共 ${SIZE_COUNT} 种尺寸。`,
      link: { href: '/blog/how-to-photograph-food', anchor: '上传前先看：美食怎么拍，手机拍菜品图指南。' },
    },
    {
      question: '请美食摄影师要多少钱？',
      answer: `请美食摄影师，按美国的公开报价，拍一次大约 ${usdRange(foodShootUsd)}，造型、道具和授权常常另外收费。${brand} 用你的手机照片，大约 ${photoSeconds} 秒做好一张菜单图。${zhPlansSentence(offers)}`,
    },
    {
      question: '要自己写提示词吗？',
      answer: `${brand} 不用写提示词。选「外卖菜单图」「氛围美食图」或「促销海报」，光线和造型由模板决定。只有一行选填的「有什么想改的？」，比如写「辣椒油要看得见」。`,
      link: { href: '/', anchor: '看看 AI改图 的全部模板。' },
    },
    {
      question: '能直接做整张菜单吗？',
      answer: `${brand} 不能直接排整张菜单，做的是菜单里的照片。专业版一批最多上传 ${TIER_LIMITS.pro.batchMax} 张菜品照，旗舰版一批最多出 ${TIER_LIMITS.max.batchMax} 张、可同时用 ${MAX_BATCH_TEMPLATES} 个模板，40 道菜的菜单用同一个模板在旗舰版分两批就能做完。海报模板可以在生成前填好标题、菜名和价格；生成的是一整张图片，不是可再编辑文字的设计文件，菜单排版仍需用你自己的排版工具完成。`,
    },
  ],
  related: [
    { href: '/', anchor: 'AI改图', note: '全部模板，按餐饮、商品、美妆、房间、宠物和画风分类。' },
    { href: '/commercial-photography', anchor: '商业摄影', note: '网店卖家无需聘请摄影师，也能做出专业级商品图。' },
    { href: '/image-to-image-generator', anchor: '图生图在线工具', note: '看看图生图能把一张照片做成什么样。' },
    // SEO request #06: the Chinese food photography guide (Link adds /zh) replaces Pricing.
    { href: '/blog/how-to-photograph-food', anchor: '美食怎么拍', note: '拍菜前先看：用手机怎么布光、选角度、摆盘。' },
  ],
})

export const zhAiRestaurantMenu = makeZhAiRestaurantMenu(baselineOffers)
