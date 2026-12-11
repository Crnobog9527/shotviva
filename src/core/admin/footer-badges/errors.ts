// Messages the admin sees when a badge save or delete is refused (DESIGN §7: Chinese only).
export const FOOTER_BADGE_ERRORS = {
  input: '内容不完整：名称、链接地址和替代文字都要填，名称不超过 60 字，替代文字不超过 120 字。',
  url: '链接地址和图片地址都只能是 https:// 开头的完整网址。',
  rel: 'rel 只能填 noopener、noreferrer、nofollow、sponsored、ugc，多个用空格隔开；没有就留空。',
  size: '填了图片地址就要同时填宽和高（像素，1～1000）；不用图片就三项都留空。',
  notFound: '这个徽章不存在，可能已被删除，请刷新页面。',
} as const
