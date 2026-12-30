// Giữ hợp đồng cho các màn hình cũ. Sự kiện tiếp thị không được lưu hay gửi.
export type AnalyticsEvent =
  | 'landing_view'
  | 'cta_click'
  | 'share_click'
  | 'daily_plan_impression'
  | 'daily_plan_click'
  | 'onboarding_step_view'
  | 'onboarding_skip'
  // [2026-09-17, P1-6] SessionDone (lệnh 8): xem/mở CTA phụ của màn kết phiên gộp.
  | 'session_done_view'
  | 'session_done_more'

export interface AnalyticsExtra {
  refCode?: string
  utmSource?: string
  path?: string
}

export const track: (event: AnalyticsEvent, extra?: AnalyticsExtra) => void = () => undefined
