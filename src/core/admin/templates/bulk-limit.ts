// How many templates one bulk action takes (publish, edit, 首页精选, the second row's tasks): the
// server actions refuse more, and admin_bulk_edit_templates checks the same 200. The bulk bar
// stops a larger selection before anything is sent, so it never fails only at save (2026-12-01:
// ticking all 415 active templates for 「不卖这一档」 passed the review and failed on save).
export const BULK_MAX = 200
