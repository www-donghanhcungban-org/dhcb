// apps/dhcb/src/components/SubjectIllustration.tsx
// Hình ảnh động SVG SMIL thuần tuý theo từng môn học — không dùng thư viện ngoài.
// Mỗi illustration chỉ dùng màu từ palette môn học (xem Subjects.tsx SUBJECT_COLORS).

interface IllustrationProps {
  className?: string
}

// ──────────────────────────────────────────────────────────────────────────────
// TIẾNG ANH — sách mở với bong bóng hội thoại
// ──────────────────────────────────────────────────────────────────────────────
function EnglishIllustration({ className = '' }: IllustrationProps) {
  const id = 'eng-ill'
  return (
    <svg
      viewBox="0 0 200 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={`${id}-book`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id={`${id}-page`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f0fdf4" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#d1fae5" stopOpacity="0.9" />
        </linearGradient>
        <filter id={`${id}-glow`}>
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Quyển sách mở */}
      {/* Bìa trái */}
      <path
        d="M 30,35 L 100,45 L 100,130 L 30,120 Z"
        fill={`url(#${id}-book)`}
        opacity="0.85"
        filter={`url(#${id}-glow)`}
      />
      {/* Bìa phải */}
      <path d="M 170,35 L 100,45 L 100,130 L 170,120 Z" fill={`url(#${id}-book)`} opacity="0.7" />
      {/* Trang trái */}
      <path d="M 35,40 L 97,49 L 97,125 L 35,116 Z" fill={`url(#${id}-page)`} opacity="0.95" />
      {/* Trang phải */}
      <path d="M 165,40 L 103,49 L 103,125 L 165,116 Z" fill={`url(#${id}-page)`} opacity="0.9" />
      {/* Gáy sách */}
      <line x1="100" y1="45" x2="100" y2="130" stroke="#059669" strokeWidth="2" opacity="0.7" />

      {/* Dòng chữ trên trang trái */}
      {[58, 68, 78, 88, 98].map((y) => (
        <line
          key={y}
          x1="42"
          y1={y}
          x2="91"
          y2={y + 2}
          stroke="#059669"
          strokeWidth="1.5"
          opacity="0.35"
        />
      ))}
      {/* Dòng chữ trên trang phải */}
      {[58, 68, 78, 88, 98].map((y) => (
        <line
          key={y}
          x1="109"
          y1={y}
          x2="158"
          y2={y + 2}
          stroke="#059669"
          strokeWidth="1.5"
          opacity="0.25"
        />
      ))}

      {/* Bong bóng hội thoại lớn */}
      <rect
        x="108"
        y="10"
        width="72"
        height="36"
        rx="10"
        fill="#10b981"
        opacity="0.9"
        filter={`url(#${id}-glow)`}
      >
        <animate
          attributeName="opacity"
          values="0.7;0.95;0.7"
          dur="2.4s"
          repeatCount="indefinite"
        />
      </rect>
      <polygon points="128,46 118,56 138,46" fill="#10b981" opacity="0.9">
        <animate
          attributeName="opacity"
          values="0.7;0.95;0.7"
          dur="2.4s"
          repeatCount="indefinite"
        />
      </polygon>
      {/* Chữ "Hello!" trong bong bóng */}
      <text x="144" y="33" fontSize="14" fill="white" fontWeight="bold" textAnchor="middle">
        Hello!
      </text>

      {/* Bong bóng hội thoại nhỏ — bên trái */}
      <rect x="20" y="5" width="58" height="26" rx="8" fill="#059669" opacity="0.75">
        <animate
          attributeName="opacity"
          values="0.5;0.85;0.5"
          dur="3s"
          repeatCount="indefinite"
          begin="-1.2s"
        />
      </rect>
      <polygon points="40,31 30,40 50,31" fill="#059669" opacity="0.75">
        <animate
          attributeName="opacity"
          values="0.5;0.85;0.5"
          dur="3s"
          repeatCount="indefinite"
          begin="-1.2s"
        />
      </polygon>
      <text x="49" y="23" fontSize="11" fill="white" fontWeight="600" textAnchor="middle">
        Xin chào
      </text>

      {/* Dấu chấm nhắn đang gõ — ba chấm nhịp nhàng */}
      <circle cx="115" cy="138" r="4" fill="#34d399">
        <animate
          attributeName="opacity"
          values="0.3;1;0.3"
          dur="1.2s"
          repeatCount="indefinite"
          begin="0s"
        />
        <animate attributeName="r" values="3;5;3" dur="1.2s" repeatCount="indefinite" begin="0s" />
      </circle>
      <circle cx="130" cy="138" r="4" fill="#34d399">
        <animate
          attributeName="opacity"
          values="0.3;1;0.3"
          dur="1.2s"
          repeatCount="indefinite"
          begin="0.4s"
        />
        <animate
          attributeName="r"
          values="3;5;3"
          dur="1.2s"
          repeatCount="indefinite"
          begin="0.4s"
        />
      </circle>
      <circle cx="145" cy="138" r="4" fill="#34d399">
        <animate
          attributeName="opacity"
          values="0.3;1;0.3"
          dur="1.2s"
          repeatCount="indefinite"
          begin="0.8s"
        />
        <animate
          attributeName="r"
          values="3;5;3"
          dur="1.2s"
          repeatCount="indefinite"
          begin="0.8s"
        />
      </circle>

      {/* Nhãn */}
      <text x="10" y="155" fontSize="9" fill="#34d399" opacity="0.7" fontFamily="monospace">
        bilingual · interactive
      </text>
    </svg>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// LẬP TRÌNH — màn hình terminal với code chạy
// ──────────────────────────────────────────────────────────────────────────────
function ProgrammingIllustration({ className = '' }: IllustrationProps) {
  const id = 'prog-ill'
  return (
    <svg
      viewBox="0 0 200 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={`${id}-screen`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1e1b4b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <filter id={`${id}-glow`}>
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Màn hình terminal */}
      <rect x="15" y="20" width="170" height="120" rx="10" fill={`url(#${id}-screen)`} />
      <rect
        x="15"
        y="20"
        width="170"
        height="120"
        rx="10"
        stroke="#4f46e5"
        strokeWidth="1.5"
        opacity="0.6"
      />
      {/* Thanh tiêu đề */}
      <rect x="15" y="20" width="170" height="22" rx="10" fill="#1e1b4b" />
      <rect x="15" y="32" width="170" height="10" fill="#1e1b4b" />
      {/* Nút điều khiển */}
      <circle cx="30" cy="31" r="4" fill="#f43f5e" opacity="0.8" />
      <circle cx="44" cy="31" r="4" fill="#f59e0b" opacity="0.8" />
      <circle cx="58" cy="31" r="4" fill="#22c55e" opacity="0.8" />

      {/* Dòng code */}
      <text x="24" y="60" fontSize="9" fill="#818cf8" fontFamily="monospace">
        <tspan fill="#f472b6">def </tspan>
        <tspan fill="#a5f3fc">solve</tspan>
        <tspan fill="#e2e8f0">(n):</tspan>
      </text>
      <text x="24" y="73" fontSize="9" fill="#818cf8" fontFamily="monospace">
        {'  '}
        <tspan fill="#f472b6">return </tspan>
        <tspan fill="#86efac">n * (n+1) // 2</tspan>
      </text>
      <text x="24" y="86" fontSize="9" fill="#818cf8" fontFamily="monospace">
        <tspan fill="#94a3b8"># Output:</tspan>
      </text>
      <text x="24" y="99" fontSize="9" fill="#818cf8" fontFamily="monospace">
        <tspan fill="#4ade80">{'>'} </tspan>
        <tspan fill="#e2e8f0">solve(100)</tspan>
      </text>
      <text x="24" y="112" fontSize="9" fill="#818cf8" fontFamily="monospace">
        <tspan fill="#fbbf24">5050</tspan>
      </text>

      {/* Con trỏ nhấp nháy */}
      <rect x="24" y="117" width="7" height="10" rx="1" fill="#818cf8">
        <animate attributeName="opacity" values="0;1;0" dur="1s" repeatCount="indefinite" />
      </rect>

      {/* Nhãn */}
      <text x="10" y="155" fontSize="9" fill="#818cf8" opacity="0.7" fontFamily="monospace">
        Python · Logic
      </text>
    </svg>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Export chính — chọn illustration theo subjectId
// ──────────────────────────────────────────────────────────────────────────────
interface SubjectIllustrationProps {
  subjectId: string
  /** 'sm' = 80px, 'md' = 120px, 'lg' = 180px, 'hero' = 200px */
  size?: 'sm' | 'md' | 'lg' | 'hero'
  className?: string
}

const SIZE_MAP: Record<NonNullable<SubjectIllustrationProps['size']>, string> = {
  sm: 'w-20 h-16',
  md: 'w-28 h-[90px]',
  lg: 'w-44 h-[140px]',
  hero: 'w-52 h-[165px]',
}

export default function SubjectIllustration({
  subjectId,
  size = 'md',
  className = '',
}: SubjectIllustrationProps) {
  const sizeClass = SIZE_MAP[size]
  const combined = `${sizeClass} ${className}`.trim()

  switch (subjectId) {
    case 'programming':
      return <ProgrammingIllustration className={combined} />
    case 'english':
    default:
      return <EnglishIllustration className={combined} />
  }
}
