// MemoryConsentCard.tsx — Thẻ "Bạn Đồng Hành có được nhớ không?" trong studio trò chuyện (GĐ2a).
//
// Vì sao có thẻ này: trước 2026-10-11 không có đường nào cấp consent nên Companion KHÔNG BAO GIỜ
// đọc được ký ức/hồ sơ/lịch sử — mọi lượt đều như lần đầu gặp. Thẻ mời bật ký ức (một nút = cấp
// đúng hai consent chuẩn) và công tắc "Phiên không lưu" (ephemeral: không đọc gì cá nhân, không
// lưu gì — kể cả câu "ghi nhớ…"). Công tắc là `role="switch"` + `aria-checked` (WCAG 4.1.2).
import { Link } from 'react-router-dom'
import { Brain, EyeOff, Shield } from 'lucide-react'
import type { CompanionMemorySettings } from '@dhcb/core-contracts/consentGrant'
import { buttonClass } from '@core/buttonStyles'

export const COMPANION_MEMORY_PATH = '/ban-dong-hanh/ky-uc'

interface MemorySwitchProps {
  id: string
  label: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}

/** Công tắc dùng chung cho thẻ này và trang ký ức — cùng khuôn `OfflineDownloadSetting`. */
export function MemorySwitch({
  id,
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: MemorySwitchProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-semibold text-white">
          {label}
        </label>
        <p id={`${id}-desc`} className="text-xs text-zinc-400 mt-0.5">
          {description}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={`${id}-desc`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="tap-44 flex items-center justify-center rounded-full shrink-0 disabled:opacity-60"
      >
        <span
          aria-hidden="true"
          className={`relative w-11 h-6 rounded-full transition ${checked ? 'bg-accent-500' : 'bg-zinc-700'}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`}
          />
        </span>
      </button>
    </div>
  )
}

export interface MemoryConsentCardProps {
  /** `null` = chưa tải được cài đặt (mạng/lỗi) → chỉ hiện công tắc phiên tạm. */
  settings: CompanionMemorySettings | null
  ephemeral: boolean
  onEphemeralChange: (next: boolean) => void
  /** Bật cả hai công tắc ký ức bằng một nút. */
  onEnableMemory: () => Promise<void>
  enabling?: boolean
}

/**
 * Thanh ký ức GỌN, nằm ngay DƯỚI ô nhập trong khung chat cao cố định. Vì sao ở đó: khung chat
 * `h-[min(68dvh,640px)]` nên thanh này lấy chỗ từ vùng cuộn tin nhắn, KHÔNG đẩy hàng gợi ý nhanh
 * ra khỏi màn đầu ở 1440×900 (`e2e/companion-history.spec.ts` canh điều này; bản đặt phía trên
 * khung chat đã làm cổng đó đỏ — đo được chỉ dư ~37px). Một dòng ở desktop, tự xuống dòng ở 390px.
 */
export default function MemoryConsentCard({
  settings,
  ephemeral,
  onEphemeralChange,
  onEnableMemory,
  enabling = false,
}: MemoryConsentCardProps) {
  const memoryOff = settings !== null && !settings.rememberMemories
  const switchId = 'companion-ephemeral'
  return (
    <div
      role="group"
      aria-label="Ký ức và quyền riêng tư"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 pt-1 text-xs"
    >
      <div className="flex items-center gap-2">
        <label htmlFor={switchId} className="font-semibold text-zinc-200">
          Phiên không lưu
        </label>
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={ephemeral}
          aria-describedby={`${switchId}-desc`}
          onClick={() => onEphemeralChange(!ephemeral)}
          className="tap-44 flex items-center justify-center rounded-full shrink-0"
        >
          <span
            aria-hidden="true"
            className={`relative w-11 h-6 rounded-full transition ${ephemeral ? 'bg-accent-500' : 'bg-zinc-700'}`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${ephemeral ? 'translate-x-5' : ''}`}
            />
          </span>
        </button>
      </div>
      {/* Mô tả công tắc: ẩn (chỉ cho trình đọc màn hình) khi tắt; hiện rõ màu cảnh báo khi đang bật. */}
      <span
        id={`${switchId}-desc`}
        role="status"
        className={
          ephemeral
            ? 'flex items-center gap-1.5 text-amber-200 theme-light:text-amber-900'
            : 'sr-only'
        }
      >
        {ephemeral && <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
        {ephemeral
          ? 'Đang bật: lượt này không đọc ký ức/lịch sử và không lưu lại gì.'
          : 'Bật khi muốn nói chuyện mà không để lại dấu vết nào.'}
      </span>
      {memoryOff && !ephemeral && (
        <div className="flex items-center gap-2">
          <Brain className="w-3.5 h-3.5 text-accent-400 shrink-0" aria-hidden="true" />
          <span className="text-zinc-300">Chưa nhớ gì giữa các lần trò chuyện.</span>
          <button
            type="button"
            onClick={() => void onEnableMemory()}
            disabled={enabling}
            className={buttonClass({ variant: 'secondary', size: 'sm' })}
          >
            {enabling ? 'Đang bật…' : 'Bật ký ức'}
          </button>
        </div>
      )}
      {/* `min-h-11` = vùng chạm ≥ 44px (cổng u9); `theme-light:text-accent-900` vì accent-800 trên
          nền sáng chỉ đạt 6.96:1, dưới sàn AAA 7:1 cho chữ đọc (cùng cặp màu với CrisisSupportCard). */}
      <Link
        to={COMPANION_MEMORY_PATH}
        className="ml-auto inline-flex items-center gap-1.5 min-h-11 underline underline-offset-2 text-accent-300 theme-light:text-accent-900"
      >
        <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Bạn Đồng Hành nhớ gì về tôi?
      </Link>
    </div>
  )
}
