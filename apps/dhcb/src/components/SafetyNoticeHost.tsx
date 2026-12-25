import { useSyncExternalStore } from 'react'
import Modal from './Modal'
import CrisisSupportCard from './CompanionStudios/CrisisSupportCard'
import { dismissSafetyNotice, getSafetyNotice, subscribeSafetyNotice } from '../lib/safetyNotice'

/**
 * Hiện thẻ số hỗ trợ cho những màn gọi /api/agent mà không có chỗ đặt thẻ (xem lib/safetyNotice).
 * Nhập TĨNH, không nạp lười: chunk tải hỏng lúc mạng yếu là đúng lúc thẻ này không được phép mất.
 */
export default function SafetyNoticeHost() {
  const notice = useSyncExternalStore(subscribeSafetyNotice, getSafetyNotice, () => null)
  if (!notice) return null
  return (
    <Modal title="Hỗ trợ khẩn cấp" onClose={dismissSafetyNotice} variant="sheet" topmost>
      <CrisisSupportCard notice={notice} />
    </Modal>
  )
}
