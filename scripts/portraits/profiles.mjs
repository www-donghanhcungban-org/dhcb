// Pixel gốc: tâm, đỉnh, mắt, nửa khoảng mắt, môi, nửa môi, cằm, thái dương,
// vai, ngực, eo, đai, bán kính ngực và eo, tâm và bán kính cầu vai,
// đáy cầu vai và tâm bắp tay, khuỷu Y/X, cổ tay Y/X, bán kính cẳng tay.
const references = [
  {
    id: 'su',
    name: 'Bạch Kim',
    source: '01_baroque_trang_vang.webp',
    points: [
      378, 159, 241, 23, 287, 20, 317, 54, 336, 441, 585, 694, 91, 65, 132, 47, 480, 140, 545, 151,
      722, 153, 24,
    ],
  },
  {
    id: 'samurai',
    name: 'Samurai',
    source: '02_samurai_do_den.webp',
    points: [
      432, 78, 155, 24, 196, 19, 233, 58, 235, 338, 462, 551, 105, 75, 157, 54, 375, 169, 446, 183,
      610, 192, 31,
    ],
  },
  {
    id: 'rung',
    name: 'Lục Diệp',
    source: '03_sinh_hoc_rung_xanh.webp',
    points: [
      378, 143, 217, 25, 261, 20, 298, 55, 318, 437, 573, 698, 109, 79, 169, 55, 437, 182, 551, 194,
      725, 199, 31,
    ],
  },
  {
    id: 'chrome',
    name: 'Ngân Hà Bạc',
    source: '04_android_chrome_tim.webp',
    points: [
      432, 90, 167, 21, 207, 18, 239, 49, 265, 346, 467, 544, 80, 54, 111, 29, 368, 129, 452, 131,
      600, 135, 19,
    ],
  },
  {
    id: 'bien',
    name: 'Đại Dương',
    source: '05_ve_than_dai_duong.webp',
    points: [
      432, 81, 156, 22, 192, 19, 224, 51, 249, 333, 451, 525, 79, 51, 115, 33, 347, 113, 448, 129,
      584, 164, 19,
    ],
  },
  {
    id: 'dongho',
    name: 'Học Giả',
    source: '06_hoc_gia_steampunk.webp',
    points: [
      432, 80, 158, 24, 196, 22, 238, 58, 252, 350, 464, 541, 102, 73, 148, 45, 360, 160, 462, 170,
      620, 176, 30,
    ],
  },
  {
    id: 'kysu',
    name: 'Kỹ Sư',
    source: '07_ky_su_steampunk_dong_ho.webp',
    points: [
      378, 148, 236, 26, 281, 26, 315, 60, 339, 448, 565, 657, 118, 84, 171, 48, 452, 181, 557, 202,
      720, 205, 32,
    ],
  },
  {
    id: 'sen',
    name: 'Sen Ngọc',
    source: '08_su_ngoc_hoa_sen.webp',
    points: [
      378, 124, 205, 23, 258, 20, 290, 54, 316, 425, 570, 675, 92, 61, 135, 42, 443, 146, 556, 163,
      747, 165, 24,
    ],
  },
  {
    id: 'prism',
    name: 'Lăng Kính',
    source: '09_pha_le_tan_sac.webp',
    points: [
      378, 98, 187, 24, 241, 21, 278, 59, 302, 408, 535, 622, 98, 59, 142, 44, 419, 151, 518, 171,
      690, 165, 22,
    ],
  },
  {
    id: 'gothic',
    name: 'Hắc Tinh',
    source: '10_hiep_si_gothic_tim.webp',
    points: [
      378, 183, 256, 23, 305, 19, 344, 55, 348, 445, 580, 683, 111, 74, 168, 50, 484, 185, 555, 196,
      738, 192, 31,
    ],
  },
  {
    id: 'son',
    name: 'Hồng Ngọc',
    source: '11_giap_trang_do_vang.webp',
    points: [
      432, 68, 149, 22, 199, 19, 231, 54, 242, 327, 440, 523, 85, 61, 139, 36, 350, 151, 442, 159,
      609, 166, 23,
    ],
  },
  {
    id: 'cat',
    name: 'Sa Mạc',
    source: '12_nu_chien_binh_sa_mac.webp',
    points: [
      432, 71, 151, 22, 197, 20, 229, 54, 252, 336, 448, 551, 86, 58, 130, 34, 346, 143, 430, 154,
      605, 168, 23,
    ],
  },
  {
    id: 'nham',
    name: 'Dung Nham',
    source: '13_chien_binh_dung_nham_1.webp',
    points: [
      433, 74, 146, 23, 187, 20, 219, 54, 244, 336, 474, 559, 101, 69, 151, 44, 349, 164, 460, 178,
      624, 191, 26,
    ],
  },
  {
    id: 'chihuy',
    name: 'Chỉ Huy',
    source: '14_chi_huy_giap_xanh_vang.webp',
    points: [
      378, 101, 201, 27, 256, 24, 297, 63, 308, 422, 541, 608, 113, 80, 168, 49, 437, 183, 543, 189,
      726, 204, 32,
    ],
  },
  {
    id: 'bach',
    name: 'Bạch Ngọc',
    source: '15_android_trang_vang_xanh_ngoc.webp',
    points: [
      378, 113, 198, 23, 251, 20, 286, 53, 313, 413, 550, 650, 91, 60, 126, 31, 429, 135, 519, 151,
      719, 159, 23,
    ],
  },
  {
    id: 'sao',
    name: 'Ngân Hà',
    source: '16_ve_than_ngan_ha.webp',
    points: [
      378, 95, 185, 24, 242, 20, 278, 59, 302, 406, 541, 625, 100, 61, 133, 36, 417, 146, 531, 159,
      701, 175, 24,
    ],
  },
  {
    id: 'tuyet',
    name: 'Băng Tinh',
    source: '17_nu_than_bang_gia.webp',
    points: [
      378, 146, 222, 23, 271, 19, 300, 56, 326, 434, 571, 679, 95, 63, 140, 41, 438, 130, 563, 136,
      745, 168, 24,
    ],
  },
  {
    id: 'sun',
    name: 'Thái Dương',
    source: '18_ho_ve_mat_troi.webp',
    points: [
      378, 149, 230, 24, 280, 21, 314, 56, 332, 424, 558, 648, 119, 85, 171, 51, 466, 183, 553, 189,
      745, 201, 33,
    ],
  },
  {
    id: 'lam',
    name: 'Lam Quang',
    source: '19_chien_binh_xanh_lam_bac.webp',
    points: [
      378, 120, 207, 26, 260, 21, 295, 62, 325, 444, 588, 703, 124, 85, 163, 46, 443, 167, 559, 191,
      710, 215, 30,
    ],
  },
  {
    id: 'lua',
    name: 'Hổ Phách',
    source: '20_chien_binh_dung_nham_2.webp',
    points: [
      433, 59, 134, 23, 181, 21, 215, 56, 228, 318, 450, 543, 103, 68, 146, 41, 334, 161, 438, 179,
      603, 190, 27,
    ],
  },
  {
    id: 'phong',
    name: 'Phong',
    source: '21_chien_binh_xam_cam.webp',
    points: [
      432, 67, 150, 22, 201, 20, 237, 57, 243, 351, 469, 563, 106, 77, 143, 45, 368, 156, 452, 173,
      632, 184, 29,
    ],
  },
  {
    id: 'tim',
    name: 'Tử Quang',
    source: '22_android_synthwave.webp',
    points: [
      432, 74, 155, 23, 201, 21, 234, 55, 259, 349, 461, 543, 94, 57, 130, 38, 372, 137, 453, 153,
      612, 162, 23,
    ],
  },
  {
    id: 'bang',
    name: 'Bắc Cực',
    source: '24_chi_huy_giap_tuyet.webp',
    points: [
      432, 56, 134, 24, 183, 25, 236, 64, 226, 333, 470, 554, 116, 84, 162, 58, 361, 178, 457, 196,
      629, 198, 34,
    ],
  },
  {
    id: 'ngoc',
    name: 'Bạc Hà',
    source: '25_y_ta_cong_nghe.webp',
    points: [
      432, 69, 147, 22, 197, 19, 237, 52, 250, 340, 444, 532, 89, 58, 133, 35, 362, 145, 457, 156,
      629, 159, 22,
    ],
  },
  {
    id: 'neon',
    name: 'Neon',
    source: '26_android_cyberpunk_neon.webp',
    points: [
      432, 85, 164, 23, 210, 19, 239, 53, 265, 349, 466, 553, 87, 58, 126, 30, 358, 135, 452, 147,
      612, 151, 22,
    ],
  },
  {
    id: 'thep',
    name: 'Thép',
    source: '27_chien_binh_cong_nghiep_cam.webp',
    points: [
      432, 74, 154, 23, 203, 21, 241, 62, 221, 341, 470, 573, 119, 84, 166, 60, 363, 186, 455, 202,
      612, 202, 35,
    ],
  },
  {
    id: 'la',
    name: 'Mầm Xanh',
    source: '28_ve_than_nha_kinh.webp',
    points: [
      432, 95, 168, 23, 210, 21, 243, 51, 259, 352, 458, 550, 90, 60, 117, 32, 348, 97, 459, 122,
      604, 149, 22,
    ],
  },
]
export const profiles = references.map(({ id, name, source, points }) => {
  const [
    cx,
    top,
    eye,
    span,
    mouth,
    lip,
    chin,
    r,
    shoulder,
    chest,
    waist,
    belt,
    bust,
    core,
    offset,
    half,
    end,
    upper,
    elbow,
    mid,
    wrist,
    tip,
    radius,
  ] = points
  const k = 284 / (chin - top)
  const y = (v) => 120 + (v - top) * k
  return {
    id,
    name,
    source,
    points,
    face: [768, 120, y(eye), span * k, y(mouth), lip * k, 404],
    helmet: [r * k, (r + 8) * k, r * k * 0.77],
    body: [y(shoulder), y(chest), y(waist), y(belt), bust * k, core * k],
    cap: [offset * k, y(shoulder), half * k, (end - shoulder) * k],
    arm: [y(end), upper * k, y(elbow), mid * k, y(wrist), tip * k, radius * k],
    atlas: [cx, top, k],
  }
})
