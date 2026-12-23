// The device catalogue. Sizes are CSS points. "~" in notes marks a size or safe area that is an estimate.
export type Insets = [top: number, right: number, bottom: number, left: number];
/** A phone that opens like a book (`open` is its unfolded picture) or folds top to bottom (`flip`). */
export interface Fold { open?: string; w?: number; h?: number; flip?: boolean }
export interface Device {
  group: string; w: number; h: number; insets: Insets;
  chip: string; ram: number; // RAM in GB; chip '' and ram 0 where there is nothing to simulate
  picture: string; notes: string; fold?: Fold;
}

/** chip: [cores, single-core score, multi-core score]. Scores are rough Geekbench 6 figures, good for ratios only. */
export const CHIPS: Record<string, [cores: number, single: number, multi: number]> = {
  'A20 Pro': [6, 4100, 10800], 'A19 Pro': [6, 3900, 9900], 'A19': [6, 3600, 9000], 'A18 Pro': [6, 3450, 8500],
  'A18': [6, 3300, 8100], 'A17 Pro': [6, 2900, 7200], 'A16': [6, 2600, 6600], 'A15': [6, 2300, 5700],
  'A14': [6, 2100, 4900], 'A13': [6, 1750, 4200], 'A9': [2, 540, 1000],
  'Snapdragon 8 Elite Gen 5': [8, 3700, 11500], 'Snapdragon 8 Elite': [8, 3100, 9800], 'Dimensity 9500': [8, 3500, 10500],
  'Snapdragon 8 Gen 3': [8, 2250, 7000], 'Snapdragon 888': [8, 1500, 3900], 'Exynos 2100': [8, 1450, 3900],
  'Snapdragon 865': [8, 1250, 3300], 'Exynos 990': [8, 1200, 3000], 'Snapdragon 855': [8, 1000, 2900],
  'Snapdragon 765G': [8, 800, 2000], 'Snapdragon 821': [4, 420, 850], 'Helio P35': [8, 200, 950],
  'Tensor G6': [8, 2500, 6800], 'Tensor G5': [8, 2300, 6200], 'Tensor G3': [9, 1750, 4400], 'Tensor G2': [8, 1450, 3600],
  'Dimensity 1200': [8, 1150, 3400], 'Kirin 990 5G': [8, 1000, 3100], 'Kirin 980': [8, 900, 2500],
  'Exynos 2600': [10, 3300, 11000], 'Exynos 1330': [8, 950, 2100], 'Helio G99': [8, 730, 2000], 'Dimensity 6300': [8, 780, 2000],
  'Exynos 2500': [10, 2350, 8100], 'Exynos 2400': [10, 2150, 6700], 'Exynos 2200': [8, 1600, 3700], 'Snapdragon 8 Gen 2': [8, 2000, 5400],
  'Snapdragon 8+ Gen 1': [8, 1750, 4500], 'Snapdragon 8 Gen 1': [8, 1700, 4000], 'Exynos 9820': [8, 1050, 2400], 'Exynos 9810': [8, 700, 2000],
  'Exynos 8895': [8, 500, 1700], 'Exynos 8890': [8, 430, 1400], 'Exynos 7420': [8, 330, 1300], 'Snapdragon 805': [4, 250, 750],
  'Snapdragon 801': [4, 220, 650], 'Exynos 5410': [8, 180, 550], 'Exynos 5420': [8, 180, 550], 'Exynos 4412': [4, 130, 400],
  'Exynos 4210': [2, 90, 170], 'Exynos 1680': [8, 1500, 4300], 'Exynos 1580': [8, 1350, 3900], 'Exynos 1480': [8, 1150, 3400],
  'Exynos 1380': [8, 1000, 2800], 'Exynos 1280': [8, 850, 1900], 'Snapdragon 6 Gen 3': [8, 1050, 2900], 'Snapdragon 7s Gen 3': [8, 1150, 3200],
  'Snapdragon 778G': [8, 1000, 2900], 'Snapdragon 750G': [8, 650, 1900], 'Snapdragon 730': [8, 550, 1700], 'Snapdragon 720G': [8, 560, 1600],
  'Snapdragon 695': [8, 900, 2000], 'Snapdragon 680': [8, 410, 1450], 'Snapdragon 670': [8, 380, 1400], 'Snapdragon 835': [8, 480, 1500],
  'Snapdragon 652': [8, 260, 1000], 'Snapdragon 615': [8, 130, 600], 'Snapdragon 450': [8, 170, 800], 'Snapdragon 429': [4, 150, 450],
  'Snapdragon 410': [4, 100, 330], 'Snapdragon 400': [4, 90, 300], 'Exynos 9611': [8, 350, 1300], 'Exynos 7904': [8, 280, 1000],
  'Exynos 7580': [8, 130, 650], 'Exynos 850': [8, 180, 950], 'Dimensity 9400+': [8, 2800, 8800], 'Dimensity 9300+': [8, 2200, 7300],
  'Dimensity 7300': [8, 1000, 3000], 'Dimensity 1080': [8, 950, 2300], 'Dimensity 700': [8, 550, 1700], 'Helio G80': [8, 410, 1350],
  'Helio P65': [8, 350, 1250], 'Unisoc T618': [8, 400, 1400], 'MT6739': [4, 100, 300],
  'Mid-range chip': [8, 1100, 3200],
};

const d = (group: string, w: number, h: number, insets: Insets, chip: string, ram: number, picture = '', notes = '', fold?: Fold): Device =>
  ({ group, w, h, insets, chip, ram, picture, notes, fold });
const I: Insets = [62, 0, 34, 0], N: Insets = [47, 0, 34, 0], P: Insets = [59, 0, 34, 0], A: Insets = [36, 0, 24, 0], NONE: Insets = [0, 0, 0, 0];

// Pictures named "<name> - <colour> - <width>x<height>.png" are found by themselves (see variants() in app.ts); others are named here.
export const DEVICES: Record<string, Device> = {
  'iPhone 18 Pro Max': d('iPhone', 440, 956, I, 'A20 Pro', 12, '', '~safe area'),
  'iPhone 18 Pro': d('iPhone', 402, 874, I, 'A20 Pro', 12, '', '~safe area'),
  'iPhone Duo': d('iPhone', 466, 678, [20, 84, 20, 0], 'A20 Pro', 12, 'iPhone Duo - Folded - 1531x2138.png', '~size, safe area and RAM', { open: 'iPhone Duo - Unfolded - 1954x1400.png', w: 890, h: 626 }),
  'iPhone 17 Pro Max': d('iPhone', 440, 956, I, 'A19 Pro', 12),
  'iPhone 17 Pro': d('iPhone', 402, 874, I, 'A19 Pro', 12),
  'iPhone 17': d('iPhone', 402, 874, I, 'A19', 8),
  'iPhone Air': d('iPhone', 420, 912, [68, 0, 34, 0], 'A19 Pro', 12),
  'iPhone 16 Pro Max': d('iPhone', 440, 956, I, 'A18 Pro', 8),
  'iPhone 16 Pro': d('iPhone', 402, 874, I, 'A18 Pro', 8),
  'iPhone 16 Plus': d('iPhone', 430, 932, P, 'A18', 8),
  'iPhone 16': d('iPhone', 393, 852, P, 'A18', 8),
  'iPhone 15 Pro Max': d('iPhone', 430, 932, P, 'A17 Pro', 8, 'iPhone 15 Pro Max - 1530x3036.png'),
  'iPhone 15 Pro': d('iPhone', 393, 852, P, 'A17 Pro', 8, 'iPhone 15 Pro - 1419x2796.png'),
  'iPhone 15 Plus': d('iPhone', 430, 932, P, 'A16', 6, 'iPhone 15 Plus - 1530x3036.png'),
  'iPhone 15': d('iPhone', 393, 852, P, 'A16', 6, 'iPhone 15 - 1419x2796.png'),
  'iPhone 14 Pro Max': d('iPhone', 430, 932, P, 'A16', 6, 'iPhone 14 Pro Max - 1450x2936.png'),
  'iPhone 14 Pro': d('iPhone', 393, 852, P, 'A16', 6, 'iPhone 14 Pro - 1339x2716.png'),
  'iPhone 14 Plus': d('iPhone', 428, 926, N, 'A15', 6, 'iPhone 14 Plus - 1464x2978.png'),
  'iPhone 14': d('iPhone', 390, 844, N, 'A15', 6, 'iPhone 14 - 1370x2732.png'),
  'iPhone 13 Pro Max': d('iPhone', 428, 926, N, 'A15', 6, 'iPhone 13 Pro Max - 1684x3178.png'),
  'iPhone 13 Pro': d('iPhone', 390, 844, N, 'A15', 6, 'iPhone 13 Pro - 1570x2932.png'),
  'iPhone 13': d('iPhone', 390, 844, N, 'A15', 4, 'iPhone 13 - 1570x2932.png'),
  'iPhone 13 mini': d('iPhone', 375, 812, [50, 0, 34, 0], 'A15', 4, 'iPhone 13 mini - 1480x2740.png'),
  'iPhone 12 Pro Max': d('iPhone', 428, 926, N, 'A14', 6),
  'iPhone 12 / 12 Pro': d('iPhone', 390, 844, N, 'A14', 4, '', '12 Pro has 6 GB'),
  'iPhone 12 mini': d('iPhone', 375, 812, [50, 0, 34, 0], 'A14', 4),
  'iPhone 11 Pro Max': d('iPhone', 414, 896, [44, 0, 34, 0], 'A13', 4),
  'iPhone 11 / XR': d('iPhone', 414, 896, [48, 0, 34, 0], 'A13', 4, '', 'XR is slower: A12, 3 GB'),
  'iPhone 11 Pro / X': d('iPhone', 375, 812, [44, 0, 34, 0], 'A13', 4, '', 'X is slower: A11, 3 GB'),
  'iPhone SE (2020, 2022)': d('iPhone', 375, 667, [20, 0, 0, 0], 'A13', 3, 'iPhone SE (2020, 2022) - 1050x1934.png', '2022 model is faster: A15, 4 GB'),
  'iPhone SE (2016) / 5': d('iPhone', 320, 568, [20, 0, 0, 0], 'A9', 2, '', 'iPhone 5 is slower'),
  'iPad mini (A20 Pro)': d('iPad', 756, 1158, [24, 0, 20, 0], 'A20 Pro', 12, '', '~safe area and RAM'),
  'Galaxy S26 Ultra': d('Samsung S', 384, 832, A, 'Snapdragon 8 Elite Gen 5', 12, ''),
  'Galaxy S26': d('Samsung S', 360, 780, A, 'Exynos 2600', 12, '', '~chip score'),
  'Galaxy Z Fold7': d('Samsung Z', 412, 960, A, 'Snapdragon 8 Elite', 12, '', '', { w: 750, h: 832 }),
  'Galaxy Z Flip8': d('Samsung Z', 412, 960, A, 'Exynos 2600', 12, '', '~chip', { flip: true }),
  'Galaxy A17 5G': d('Samsung A', 384, 832, A, 'Exynos 1330', 6, '', 'also sold with 4 and 8 GB'),
  'Galaxy A07': d('Samsung A', 384, 854, A, 'Helio G99', 4),
  'Galaxy Z Fold8': d('Samsung Z', 475, 751, A, 'Snapdragon 8 Elite Gen 5', 12, '', '~', { w: 933, h: 704 }),
  'Galaxy S24 Ultra': d('Samsung S', 384, 832, A, 'Snapdragon 8 Gen 3', 12, ''),
  'Galaxy S21 Ultra': d('Samsung S', 384, 854, A, 'Exynos 2100', 12, ''),
  'Galaxy S21+': d('Samsung S', 384, 854, A, 'Exynos 2100', 8, ''),
  'Galaxy S21': d('Samsung S', 360, 800, A, 'Exynos 2100', 8, ''),
  'Galaxy S20 Ultra': d('Samsung S', 412, 915, A, 'Exynos 990', 12, ''),
  'Galaxy S20+': d('Samsung S', 384, 854, A, 'Exynos 990', 8, ''),
  'Galaxy S20': d('Samsung S', 360, 800, A, 'Exynos 990', 8, ''),
  'Galaxy Z Flip3': d('Samsung Z', 360, 880, A, 'Snapdragon 888', 8, '', '', { flip: true }),
  'Galaxy Z Fold2': d('Samsung Z', 311, 861, A, 'Snapdragon 865', 12, '', '~', { w: 674, h: 841 }),
  'Galaxy A12': d('Samsung A', 360, 800, A, 'Helio P35', 4, ''),
  // Every other Samsung model with an official bezel. Sizes marked ~ are worked out from the screen resolution.
  'Galaxy S26+': d('Samsung S', 384, 832, A, 'Exynos 2600', 12, '', '~size'),
  'Galaxy S26 FE': d('Samsung S', 384, 832, A, 'Exynos 2500', 8, '', '~size, ~chip'),
  'Galaxy S25 Ultra': d('Samsung S', 384, 832, A, 'Snapdragon 8 Elite', 12, '', '~size'),
  'Galaxy S25+': d('Samsung S', 384, 832, A, 'Snapdragon 8 Elite', 12, '', '~size'),
  'Galaxy S25': d('Samsung S', 360, 780, A, 'Snapdragon 8 Elite', 12, '', '~size'),
  'Galaxy S25 Edge': d('Samsung S', 384, 832, A, 'Snapdragon 8 Elite', 12, '', '~size'),
  'Galaxy S25 FE': d('Samsung S', 384, 832, A, 'Exynos 2400', 8, '', '~size'),
  'Galaxy S24+': d('Samsung S', 384, 832, A, 'Exynos 2400', 12, '', ''),
  'Galaxy S24': d('Samsung S', 360, 780, A, 'Exynos 2400', 8, '', ''),
  'Galaxy S24 FE': d('Samsung S', 384, 832, A, 'Exynos 2400', 8, '', '~size'),
  'Galaxy S23 Ultra': d('Samsung S', 384, 823, A, 'Snapdragon 8 Gen 2', 8, '', ''),
  'Galaxy S23+': d('Samsung S', 384, 832, A, 'Snapdragon 8 Gen 2', 8, '', ''),
  'Galaxy S23': d('Samsung S', 360, 780, A, 'Snapdragon 8 Gen 2', 8, '', ''),
  'Galaxy S23 FE': d('Samsung S', 360, 780, A, 'Exynos 2200', 8, '', '~size'),
  'Galaxy S22 Ultra': d('Samsung S', 384, 823, A, 'Exynos 2200', 8, '', ''),
  'Galaxy S22+': d('Samsung S', 384, 832, A, 'Exynos 2200', 8, '', ''),
  'Galaxy S22': d('Samsung S', 360, 780, A, 'Exynos 2200', 8, '', ''),
  'Galaxy S21 FE': d('Samsung S', 360, 800, A, 'Exynos 2100', 6, '', '~size'),
  'Galaxy S20 FE': d('Samsung S', 360, 800, A, 'Exynos 990', 6, '', '~size'),
  'Galaxy S10+': d('Samsung S', 411, 869, A, 'Exynos 9820', 8, '', '~size'),
  'Galaxy S10': d('Samsung S', 360, 760, A, 'Exynos 9820', 8, '', '~size'),
  'Galaxy S10e': d('Samsung S', 360, 760, A, 'Exynos 9820', 6, '', '~size'),
  'Galaxy S10 Lite': d('Samsung S', 411, 914, A, 'Snapdragon 855', 6, '', '~size'),
  'Galaxy S9+': d('Samsung S', 411, 846, A, 'Exynos 9810', 6, '', ''),
  'Galaxy S9': d('Samsung S', 360, 740, A, 'Exynos 9810', 4, '', ''),
  'Galaxy S8+': d('Samsung S', 411, 846, A, 'Exynos 8895', 4, '', '~size'),
  'Galaxy S8': d('Samsung S', 360, 740, A, 'Exynos 8895', 4, '', ''),
  'Galaxy S7 Edge': d('Samsung S', 360, 640, A, 'Exynos 8890', 4, '', '~size'),
  'Galaxy S7': d('Samsung S', 360, 640, A, 'Exynos 8890', 4, '', ''),
  'Galaxy S6': d('Samsung S', 360, 640, A, 'Exynos 7420', 3, '', ''),
  'Galaxy S5': d('Samsung S', 360, 640, A, 'Snapdragon 801', 2, '', '~size'),
  'Galaxy S4': d('Samsung S', 360, 640, A, 'Exynos 5410', 2, '', '~size'),
  'Galaxy S3': d('Samsung S', 360, 640, A, 'Exynos 4412', 2, '', '~size, real phone has 1 GB'),
  'Galaxy S2': d('Samsung S', 320, 533, A, 'Exynos 4210', 2, '', '~size, real phone has 1 GB'),
  'Galaxy Z Fold8 Ultra': d('Samsung Z', 411, 960, A, 'Snapdragon 8 Elite Gen 5', 16, '', '~size, ~chip and RAM', { w: 859, h: 954 }),
  'Galaxy Z TriFold': d('Samsung Z', 411, 960, A, 'Snapdragon 8 Elite', 16, '', '~size', { w: 823, h: 603 }),
  'Galaxy Z Fold6': d('Samsung Z', 369, 905, A, 'Snapdragon 8 Gen 3', 12, '', '~size', { w: 707, h: 823 }),
  'Galaxy Z Fold5': d('Samsung Z', 344, 882, A, 'Snapdragon 8 Gen 2', 12, '', '~size', { w: 690, h: 829 }),
  'Galaxy Z Fold4': d('Samsung Z', 344, 882, A, 'Snapdragon 8+ Gen 1', 12, '', '~size', { w: 690, h: 829 }),
  'Galaxy Z Fold3': d('Samsung Z', 317, 864, A, 'Snapdragon 888', 12, '', '~size', { w: 674, h: 841 }),
  'Galaxy Fold': d('Samsung Z', 360, 840, A, 'Snapdragon 855', 12, '', '~size', { w: 768, h: 1076 }),
  'Galaxy Z Flip7': d('Samsung Z', 411, 960, A, 'Exynos 2500', 12, '', '~size', { flip: true }),
  'Galaxy Z Flip7 FE': d('Samsung Z', 360, 880, A, 'Exynos 2400', 8, '', '~size', { flip: true }),
  'Galaxy Z Flip6': d('Samsung Z', 360, 880, A, 'Snapdragon 8 Gen 3', 12, '', '~size', { flip: true }),
  'Galaxy Z Flip5': d('Samsung Z', 360, 880, A, 'Snapdragon 8 Gen 2', 8, '', '~size', { flip: true }),
  'Galaxy Z Flip4': d('Samsung Z', 360, 880, A, 'Snapdragon 8+ Gen 1', 8, '', '~size', { flip: true }),
  'Galaxy Z Flip': d('Samsung Z', 360, 879, A, 'Snapdragon 855', 8, '', '~size', { flip: true }),
  'Galaxy Note20 Ultra': d('Samsung Note', 411, 882, A, 'Exynos 990', 8, '', '~size'),
  'Galaxy Note20': d('Samsung Note', 411, 914, A, 'Exynos 990', 8, '', '~size'),
  'Galaxy Note10+': d('Samsung Note', 411, 869, A, 'Exynos 9820', 12, '', '~size'),
  'Galaxy Note10': d('Samsung Note', 411, 869, A, 'Exynos 9820', 8, '', '~size'),
  'Galaxy Note10 Lite': d('Samsung Note', 411, 914, A, 'Exynos 9810', 6, '', '~size'),
  'Galaxy Note9': d('Samsung Note', 411, 846, A, 'Exynos 9810', 6, '', '~size'),
  'Galaxy Note8': d('Samsung Note', 411, 846, A, 'Exynos 8895', 6, '', '~size'),
  'Galaxy Note FE': d('Samsung Note', 411, 731, A, 'Exynos 8890', 4, '', '~size'),
  'Galaxy Note 5': d('Samsung Note', 480, 853, A, 'Exynos 7420', 4, '', ''),
  'Galaxy Note 4': d('Samsung Note', 360, 640, A, 'Snapdragon 805', 3, '', '~size'),
  'Galaxy Note 3': d('Samsung Note', 360, 640, A, 'Snapdragon 801', 3, '', '~size, chip is the close Snapdragon 800'),
  'Galaxy Note2': d('Samsung Note', 360, 640, A, 'Exynos 4412', 2, '', '~size'),
  'Galaxy Note': d('Samsung Note', 400, 640, A, 'Exynos 4210', 2, '', '~size, real phone has 1 GB'),
  'Galaxy A57 5G': d('Samsung A', 384, 832, A, 'Exynos 1680', 8, '', '~size, ~chip'),
  'Galaxy A56 5G': d('Samsung A', 384, 832, A, 'Exynos 1580', 8, '', '~size'),
  'Galaxy A55 5G': d('Samsung A', 384, 832, A, 'Exynos 1480', 8, '', '~size'),
  'Galaxy A54 5G': d('Samsung A', 384, 832, A, 'Exynos 1380', 6, '', '~size'),
  'Galaxy A53 5G': d('Samsung A', 411, 914, A, 'Exynos 1280', 6, '', '~size'),
  'Galaxy A52': d('Samsung A', 411, 914, A, 'Snapdragon 720G', 4, '', '~size'),
  'Galaxy A51': d('Samsung A', 411, 914, A, 'Exynos 9611', 4, '', '~size'),
  'Galaxy A73 5G': d('Samsung A', 411, 914, A, 'Snapdragon 778G', 6, '', '~size'),
  'Galaxy A72': d('Samsung A', 411, 914, A, 'Snapdragon 720G', 6, '', '~size'),
  'Galaxy A71': d('Samsung A', 411, 914, A, 'Snapdragon 730', 6, '', '~size'),
  'Galaxy A42 5G': d('Samsung A', 360, 800, A, 'Snapdragon 750G', 4, '', '~size'),
  'Galaxy A37 5G': d('Samsung A', 384, 832, A, 'Mid-range chip', 6, '', '~size, ~chip'),
  'Galaxy A36 5G': d('Samsung A', 384, 832, A, 'Snapdragon 6 Gen 3', 6, '', '~size'),
  'Galaxy A35 5G': d('Samsung A', 384, 832, A, 'Exynos 1380', 6, '', '~size'),
  'Galaxy A34 5G': d('Samsung A', 384, 832, A, 'Dimensity 1080', 6, '', '~size'),
  'Galaxy A33 5G': d('Samsung A', 411, 914, A, 'Exynos 1280', 6, '', '~size'),
  'Galaxy A32 5G': d('Samsung A', 360, 800, A, 'Dimensity 700', 4, '', '~size'),
  'Galaxy A32': d('Samsung A', 411, 914, A, 'Helio G80', 4, '', '~size'),
  'Galaxy A31': d('Samsung A', 411, 914, A, 'Helio P65', 4, '', '~size'),
  'Galaxy A27 5G': d('Samsung A', 384, 832, A, 'Mid-range chip', 6, '', '~size, ~chip'),
  'Galaxy A26 5G': d('Samsung A', 384, 832, A, 'Exynos 1380', 6, '', '~size'),
  'Galaxy A25 5G': d('Samsung A', 384, 832, A, 'Exynos 1280', 6, '', '~size'),
  'Galaxy A24': d('Samsung A', 384, 832, A, 'Helio G99', 4, '', '~size'),
  'Galaxy A23 5G': d('Samsung A', 384, 856, A, 'Snapdragon 695', 4, '', '~size'),
  'Galaxy A22 5G': d('Samsung A', 411, 914, A, 'Dimensity 700', 4, '', '~size'),
  'Galaxy A22': d('Samsung A', 360, 800, A, 'Helio G80', 4, '', '~size'),
  'Galaxy A21s': d('Samsung A', 360, 800, A, 'Exynos 850', 3, '', '~size'),
  'Galaxy A18': d('Samsung A', 384, 832, A, 'Exynos 1330', 4, '', '~size, ~chip'),
  'Galaxy A16 5G': d('Samsung A', 384, 832, A, 'Exynos 1330', 4, '', '~size'),
  'Galaxy A15 5G': d('Samsung A', 384, 832, A, 'Dimensity 6300', 4, '', '~size, chip is the close Dimensity 6100+'),
  'Galaxy A14 5G': d('Samsung A', 384, 856, A, 'Dimensity 700', 4, '', '~size'),
  'Galaxy A13 5G': d('Samsung A', 384, 856, A, 'Dimensity 700', 4, '', '~size'),
  'Galaxy A11': d('Samsung A', 360, 780, A, 'Snapdragon 450', 2, '', '~size'),
  'Galaxy A08': d('Samsung A', 384, 853, A, 'Helio G99', 4, '', '~size, ~chip'),
  'Galaxy A06': d('Samsung A', 384, 853, A, 'Helio G80', 4, '', '~size, chip is the close Helio G85'),
  'Galaxy A05s': d('Samsung A', 384, 853, A, 'Snapdragon 680', 4, '', '~size'),
  'Galaxy A05': d('Samsung A', 384, 853, A, 'Helio G80', 4, '', '~size, chip is the close Helio G85'),
  'Galaxy A04': d('Samsung A', 360, 800, A, 'Helio P35', 3, '', '~size'),
  'Galaxy A03s': d('Samsung A', 360, 800, A, 'Helio P35', 3, '', '~size'),
  'Galaxy A02s': d('Samsung A', 360, 800, A, 'Snapdragon 450', 3, '', '~size'),
  'Galaxy A01 Core': d('Samsung A', 360, 740, A, 'MT6739', 2, '', '~size, real phone has 1 GB'),
  'Galaxy A9': d('Samsung A', 360, 640, A, 'Snapdragon 652', 3, '', '~size'),
  'Galaxy A8 2016': d('Samsung A', 360, 640, A, 'Exynos 7420', 3, '', '~size'),
  'Galaxy A7 2016': d('Samsung A', 360, 640, A, 'Exynos 7580', 3, '', '~size'),
  'Galaxy A7 2015': d('Samsung A', 360, 640, A, 'Snapdragon 615', 2, '', '~size'),
  'Galaxy A5 2016': d('Samsung A', 360, 640, A, 'Exynos 7580', 2, '', '~size'),
  'Galaxy A5 2014': d('Samsung A', 360, 640, A, 'Snapdragon 410', 2, '', '~size'),
  'Galaxy A3 2016': d('Samsung A', 360, 640, A, 'Snapdragon 410', 2, '', '~size, real phone has 1.5 GB and an Exynos 7578'),
  'Galaxy A3 2015': d('Samsung A', 360, 640, A, 'Snapdragon 410', 2, '', '~size, real phone has 1 GB'),
  'Galaxy Tab S12 Ultra': d('Samsung tablets', 924, 1480, A, 'Dimensity 9400+', 12, '', '~size, ~chip'),
  'Galaxy Tab S12+': d('Samsung tablets', 876, 1400, A, 'Dimensity 9400+', 12, '', '~size, ~chip'),
  'Galaxy Tab S11 Ultra': d('Samsung tablets', 924, 1480, A, 'Dimensity 9400+', 12, '', '~size'),
  'Galaxy Tab S11': d('Samsung tablets', 800, 1280, A, 'Dimensity 9400+', 12, '', '~size'),
  'Galaxy Tab S10 Ultra': d('Samsung tablets', 924, 1480, A, 'Dimensity 9300+', 12, '', '~size'),
  'Galaxy Tab S10+': d('Samsung tablets', 876, 1400, A, 'Dimensity 9300+', 12, '', '~size'),
  'Galaxy Tab S10 FE+': d('Samsung tablets', 900, 1440, A, 'Exynos 1580', 8, '', '~size'),
  'Galaxy Tab S10 FE': d('Samsung tablets', 800, 1280, A, 'Exynos 1580', 8, '', '~size'),
  'Galaxy Tab S10 Lite': d('Samsung tablets', 800, 1280, A, 'Exynos 1380', 6, '', '~size'),
  'Galaxy Tab S9 Ultra': d('Samsung tablets', 924, 1480, A, 'Snapdragon 8 Gen 2', 12, '', '~size'),
  'Galaxy Tab S9+': d('Samsung tablets', 876, 1400, A, 'Snapdragon 8 Gen 2', 12, '', '~size'),
  'Galaxy Tab S9': d('Samsung tablets', 800, 1280, A, 'Snapdragon 8 Gen 2', 8, '', '~size'),
  'Galaxy Tab S9 FE+': d('Samsung tablets', 800, 1280, A, 'Exynos 1380', 8, '', '~size'),
  'Galaxy Tab S9 FE': d('Samsung tablets', 800, 1280, A, 'Exynos 1380', 6, '', '~size'),
  'Galaxy Tab S8 Ultra': d('Samsung tablets', 924, 1480, A, 'Snapdragon 8 Gen 1', 8, '', '~size'),
  'Galaxy Tab S8+': d('Samsung tablets', 876, 1400, A, 'Snapdragon 8 Gen 1', 8, '', '~size'),
  'Galaxy Tab S8': d('Samsung tablets', 800, 1280, A, 'Snapdragon 8 Gen 1', 8, '', '~size'),
  'Galaxy Tab S7+': d('Samsung tablets', 876, 1400, A, 'Snapdragon 865', 6, '', '~size'),
  'Galaxy Tab S7': d('Samsung tablets', 800, 1325, A, 'Snapdragon 865', 6, '', '~size'),
  'Galaxy Tab S7 FE': d('Samsung tablets', 800, 1280, A, 'Snapdragon 750G', 4, '', '~size'),
  'Galaxy Tab S6': d('Samsung tablets', 800, 1280, A, 'Snapdragon 855', 6, '', '~size'),
  'Galaxy Tab S6 Lite': d('Samsung tablets', 800, 1333, A, 'Exynos 9611', 4, '', '~size'),
  'Galaxy Tab S5e': d('Samsung tablets', 800, 1280, A, 'Snapdragon 670', 4, '', '~size'),
  'Galaxy Tab S4 10.5': d('Samsung tablets', 800, 1280, A, 'Snapdragon 835', 4, '', '~size'),
  'Galaxy Tab S 10.5': d('Samsung tablets', 800, 1280, A, 'Exynos 5420', 3, '', '~size'),
  'Galaxy Tab S 8.4': d('Samsung tablets', 800, 1280, A, 'Exynos 5420', 3, '', '~size'),
  'Galaxy Tab Pro 12.2': d('Samsung tablets', 800, 1280, A, 'Snapdragon 801', 3, '', '~size, chip is the close Snapdragon 800'),
  'Galaxy Tab Pro 10.1': d('Samsung tablets', 800, 1280, A, 'Snapdragon 801', 2, '', '~size, chip is the close Snapdragon 800'),
  'Galaxy Tab Pro 8.4': d('Samsung tablets', 800, 1280, A, 'Snapdragon 801', 2, '', '~size, chip is the close Snapdragon 800'),
  'Galaxy Tab A11+': d('Samsung tablets', 800, 1280, A, 'Dimensity 7300', 6, '', '~size'),
  'Galaxy Tab A11': d('Samsung tablets', 600, 1005, A, 'Helio G99', 4, '', '~size'),
  'Galaxy Tab A9+': d('Samsung tablets', 800, 1280, A, 'Snapdragon 695', 4, '', '~size'),
  'Galaxy Tab A9': d('Samsung tablets', 600, 1005, A, 'Helio G99', 4, '', '~size'),
  'Galaxy Tab A8 10.5 (2021)': d('Samsung tablets', 800, 1280, A, 'Unisoc T618', 3, '', '~size'),
  'Galaxy Tab A7 Lite': d('Samsung tablets', 600, 1005, A, 'Helio P35', 3, '', '~size, chip is the close Helio P22T'),
  'Galaxy Tab A 10.5': d('Samsung tablets', 800, 1280, A, 'Snapdragon 450', 3, '', '~size'),
  'Galaxy Tab A 10.1 (2019)': d('Samsung tablets', 800, 1280, A, 'Exynos 7904', 2, '', '~size'),
  'Galaxy Tab A 8.0 (2019)': d('Samsung tablets', 600, 960, A, 'Snapdragon 429', 2, '', '~size'),
  'Galaxy Tab A 9.7': d('Samsung tablets', 768, 1024, A, 'Snapdragon 410', 2, '', '~size, real tablet has 1.5 GB'),
  'Galaxy Tab Active5 Pro': d('Samsung tablets', 1280, 800, A, 'Snapdragon 7s Gen 3', 6, '', '~size'),
  'Galaxy Tab Active5': d('Samsung tablets', 800, 1280, A, 'Exynos 1380', 6, '', '~size'),
  'Galaxy Tab Active4 Pro': d('Samsung tablets', 1280, 800, A, 'Snapdragon 778G', 4, '', '~size'),
  'Galaxy Tab Active3': d('Samsung tablets', 800, 1280, A, 'Exynos 9810', 4, '', '~size'),
  'Galaxy Tab Active Pro': d('Samsung tablets', 1280, 800, A, 'Snapdragon 670', 4, '', '~size'),
  'Galaxy Tab 4 10.1': d('Samsung tablets', 800, 1280, A, 'Snapdragon 400', 2, '', '~size, real tablet has 1.5 GB'),
  'Galaxy Tab 4 7.0': d('Samsung tablets', 600, 960, A, 'Snapdragon 400', 2, '', '~size, real tablet has 1.5 GB'),
  'Galaxy Note 10.1 2014': d('Samsung tablets', 800, 1280, A, 'Exynos 5420', 3, '', '~size'),
  'Galaxy Note 10.1': d('Samsung tablets', 800, 1280, A, 'Exynos 4412', 2, '', '~size'),
  'Pixel 11 Pro XL': d('Google', 448, 998, A, 'Tensor G6', 16, '', '~chip score'),
  'Pixel 11': d('Google', 412, 924, A, 'Tensor G6', 12, '', '~chip score'),
  'Pixel 10 Pro Fold': d('Google', 444, 970, A, 'Tensor G5', 16, 'Pixel 10 Pro Fold - Folded - 1542x3099.png', '', { open: 'Pixel 10 Pro Fold - Unfolded - 2445x2523.png', w: 755, h: 783 }),
  'Pixel 10 Pro XL': d('Google', 448, 997, A, 'Tensor G5', 16),
  'Pixel 10': d('Google', 411, 923, A, 'Tensor G5', 12),
  'Pixel 8': d('Google', 412, 915, A, 'Tensor G3', 8, 'Pixel 8 - 1956x4200.png'),
  'Pixel 7': d('Google', 412, 915, A, 'Tensor G2', 8, 'Pixel 7 - 1118x2361.png'),
  'Pixel 5': d('Google', 393, 851, A, 'Snapdragon 765G', 8, 'Pixel 5 - 1480x2740.png'),
  'Pixel 4 XL': d('Google', 412, 869, A, 'Snapdragon 855', 6, 'Pixel 4 XL - 1640x3540.png'),
  'Pixel 4': d('Google', 393, 830, A, 'Snapdragon 855', 6, 'Pixel 4 - 1280x2680.png'),
  'Pixel (2016)': d('Google', 411, 731, A, 'Snapdragon 821', 4, 'Pixel (2016) - 1500x1500.png'),
  'Xiaomi 17 Ultra': d('Other Android', 394, 857, A, 'Snapdragon 8 Elite Gen 5', 16, 'Xiaomi 17 Ultra - 1472x3072.png', '~'),
  'Xiaomi 17T Pro': d('Other Android', 394, 853, A, 'Dimensity 9500', 12, 'Xiaomi 17T Pro - 1456x3040.png', '~size and chip'),
  'Redmi Note 17': d('Other Android', 393, 874, A, 'Mid-range chip', 8, 'Redmi Note 17 - 1440x3072.png', '~size, chip and RAM'),
  'Redmi Note 14 4G': d('Other Android', 393, 873, A, 'Helio G99', 8, '', 'also sold with 6 GB'),
  'Moto G Power 2025': d('Other Android', 444, 980, A, 'Dimensity 6300', 8),
  'Honor 600 Pro': d('Other Android', 390, 842, A, 'Snapdragon 8 Elite', 12, 'Honor 600 Pro - 1424x2952.png', '~size and chip'),
  'OnePlus Nord 2': d('Other Android', 412, 915, A, 'Dimensity 1200', 8, 'OnePlus Nord 2 - 1392x3016.png'),
  'OnePlus 8 Pro': d('Other Android', 412, 919, A, 'Snapdragon 865', 8, 'OnePlus 8 Pro - 784x1716.png'),
  'Oppo Find X3 Pro': d('Other Android', 360, 804, A, 'Snapdragon 888', 12, 'Oppo Find X3 Pro - 1232x2736.png'),
  'Huawei P40 Pro+': d('Other Android', 400, 880, A, 'Kirin 990 5G', 8, 'Huawei P40 Pro+ - 1321x2490.png'),
  'Huawei P30 Pro': d('Other Android', 360, 780, A, 'Kirin 980', 8, 'Huawei P30 Pro - 1400x3024.png'),
  'Small phone': d('Other Android', 360, 640, A, '', 2, '', 'A generic small Android phone'),
  'Self-service kiosk': d('Big screens', 1080, 1920, NONE, '', 0, 'Self-service kiosk - 330x748.png', '~'),
  'Dell 22-inch monitor': d('Big screens', 1920, 1080, NONE, '', 0, 'Dell 22-inch monitor - 956x770.png'),
  'Nokia 3310': d('Secret', 320, 218, NONE, '', 0, 'Nokia 3310 - 1080x2500.png', 'Snake not included'),
};

/** Ready-made sets for the library. */
export const PRESETS: Record<string, string[]> = {
  'Newest flagships': ['iPhone 18 Pro Max', 'iPhone 18 Pro', 'Galaxy S26 Ultra', 'Pixel 10', 'Xiaomi 17 Ultra'],
  'Small and slow': ['iPhone SE (2020, 2022)', 'iPhone 13 mini', 'Galaxy A12', 'Galaxy A07', 'Pixel (2016)', 'Small phone'],
  'Size extremes': ['iPhone SE (2016) / 5', 'iPhone 18 Pro Max', 'iPad mini (A20 Pro)', 'Small phone'],
  'Foldables': ['iPhone Duo', 'Galaxy Z Fold8', 'Galaxy Z Fold7', 'Pixel 10 Pro Fold', 'Galaxy Z Flip8', 'Galaxy Z Fold2', 'Galaxy Z Flip3'],
  'iPhone sizes': ['iPhone SE (2020, 2022)', 'iPhone 13 mini', 'iPhone 16', 'iPhone 17 Pro', 'iPhone Air', 'iPhone 18 Pro Max'],
};
/** Places a device can be told it is at: [latitude, longitude]. */
export const PLACES: Record<string, [number, number]> = {
  'Pretoria, Menlyn': [-25.7826, 28.2756], 'Johannesburg, Sandton': [-26.1076, 28.0567],
  'Durban, Umhlanga': [-29.7262, 31.0668], 'Cape Town, Waterfront': [-33.9036, 18.4207],
};

/** Phones in these groups run as real Android emulators. Everything else is a web preview. */
export const ANDROID = new Set(['Samsung S', 'Samsung Z', 'Samsung A', 'Samsung Note', 'Samsung tablets', 'Google', 'Other Android']);

/** "Galaxy S21+" -> "galaxy-s21-plus": names a preview's own web address, and with "_" its emulator. */
export const slug = (name: string, sep = '-') =>
  name.toLowerCase().replace(/\+/g, ' plus').replace(/[^a-z0-9]+/g, ' ').trim().replaceAll(' ', sep);

/** An emulator's screen in pixels: always 1080 wide, with the density that gives the phone's size in points. */
export function pixels(dev: Device, w = dev.w, h = dev.h) {
  const density = Math.round(1080 * 160 / dev.w), even = (points: number) => Math.round(points * density / 320) * 2;
  return { w: even(w), h: even(h), density };
}

export interface Hole { w: number; h: number; x: number; y: number; sw: number; sh: number; r: number[] }

/** Finds the see-through screen in a phone picture: its box and corner radii, in picture pixels. */
export function measure(img: HTMLImageElement, startY = 0.5): Hole | null {
  const w = img.naturalWidth, h = img.naturalHeight;
  const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const a = g.getImageData(0, 0, w, h).data;
  const clear = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3]! < 128;
  const cx = w >> 1, cy = Math.round(h * startY);
  if (!clear(cx, cy)) return null;
  let left = cx, right = cx, top = cy, bottom = cy;
  while (clear(left - 1, cy)) left--;
  while (clear(right + 1, cy)) right++;
  const sw = right - left + 1;
  for (let x = left + Math.round(sw * .08); x < right - sw * .08; x += 2) { // several columns, to see past notches and cameras
    let y = cy; while (clear(x, y - 1)) y--; top = Math.min(top, y);
    y = cy; while (clear(x, y + 1)) y++; bottom = Math.max(bottom, y);
  }
  // Walk in from each corner: a circle of radius r starts 0.293r in along the diagonal.
  const radius = (x: number, y: number, dx: number, dy: number) => {
    const max = sw * .15;
    let i = 0;
    while (i < max && clear(x + i * dx, y + i * dy)) i++;
    if (i >= max) return 0;
    while (i < max && !clear(x + i * dx, y + i * dy)) i++;
    return i / .293;
  };
  return { w, h, x: left, y: top, sw, sh: bottom - top + 1,
    r: [radius(left, top, 1, 1), radius(right, top, -1, 1), radius(right, bottom, -1, -1), radius(left, bottom, 1, -1)] };
}

/** The least of a PC core a phone's core is held to, in percent. Below this, Android 16 and the screen stream (which
 * the phone's own processor encodes) leave nothing for the app: at 5% a Galaxy A12 never got an app open. */
export const SLOWEST = 20;
const EMULATOR = .38;
/** What to boot this phone with: its real memory, cores and speed, or a light 2 GB phone when `real` is off. */
export function bootArgs(name: string, host: { cores: number; single: number; limits?: boolean }, real = true) {
  const dev = DEVICES[name]!, chip = real ? CHIPS[dev.chip] : undefined;
  const cores = Math.min(chip ? chip[0] : 4, host.cores); // the emulator gives no more cores than the PC really has
  // An emulator with no limit is already slower than this PC: scrolling a real app on an S24 Ultra measured 25 ms a
  // frame (44 ms held to 53%), where the real phone takes 8. So it counts as a chip scoring EMULATOR of the PC's score,
  // and only slower chips are held back, each core to the chip's share of that. Only Linux can hold cores back
  // (`limits`); elsewhere every phone runs at the emulator's full speed.
  const share = chip ? chip[1] / (host.single * EMULATOR) : 1;
  return { avd: slug(name, '_'), ...pixels(dev), ram: chip ? Math.max(2048, dev.ram * 1024) : 2048, cores, quota: host.limits === false || share >= .95 ? 0 : Math.max(SLOWEST, Math.round(share * 100)) };
}
