// ══════════════════════════════════════════════════════════
// 買い出しダッシュ　高難易度版（試作。段の進み具合は docs/minigames/runner-hard-design.md の「進み具合」）
// 横スクロールの 2D アクション。自機の動きは minigames/runner/act.js（RunnerAct・1/60 の固定の歩み）。
// ・まだ試作：開発用の印（URL に ?runnerhard=1）がある時だけ選択画面に出る（minigames/core.js の末尾）。通常版（runner.js）には触らない
// ・この段では攻撃・敵・ボスは無い（段 4 から）。傘を差して走る・跳ぶ・ダッシュ・壁ずり・壁蹴り・スライドで、コンビニまで行く
// ・主人公の絵は通常版（runner.js の drawFigure・drawUmbrella）を写した物。共通のファイルに寄せるのは後の段
// 設計：docs/minigames/runner-hard-design.md
// ══════════════════════════════════════════════════════════
addMinigameStyle('runner_hard', `
.mg-runner_hard{background:#05040e;}
.mg-body.mg-runner_hard{max-width:none;}
#mg-screen .rh-fs{margin-left:auto;flex-shrink:0;padding:3px 9px;border:1px solid rgba(0,232,200,.55);border-radius:4px;background:rgba(0,232,200,.08);color:#00e8c8;font-size:.7rem;line-height:1.4;cursor:pointer;white-space:nowrap;}
#mg-screen:fullscreen{background:#05040e;}
.mg-runner_hard .rh-cv{position:absolute;left:0;top:0;display:block;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;outline:none;}
`);

// 試しの 1 面（区間の並び）。寸法：地面の上は y=80（2 マス）
var RunnerHardStage = RunnerHardStage || {
  id: 'jutaku', name: '雨の住宅街', W: 152, H: 14,
  rows() {
    const W = this.W, H = this.H, g = Array.from({ length: H }, () => Array(W).fill('.'));
    const put = (c, cy, ch) => { if (c >= 0 && c < W && cy >= 0 && cy < H) g[H - 1 - cy][c] = ch; };
    const fill = (c0, c1, y0, y1, ch = '#') => { for (let c = c0; c <= c1; c++) for (let y = y0; y <= y1; y++) put(c, y, ch); };
    fill(0, W - 1, 0, 1);                       // 地面（上が y=80）
    fill(0, 0, 2, H - 1); fill(W - 1, W - 1, 2, H - 1);   // 両端の壁
    put(2, 2, 'S');
    fill(14, 15, 2, 2);                         // 箱（1 マス）：ふつうのジャンプ
    fill(22, 24, 0, 1, '.'); fill(22, 24, 0, 0, '^');      // 穴（3 マス・とげ）：歩きながらのジャンプで越える
    fill(30, 32, 5, 5, '='); fill(36, 38, 7, 7, '=');      // ひさし（上からだけ乗れる）：寄り道
    put(42, 2, 'C');                            // 途中の印
    fill(48, 62, 2, 6);                         // 高い塀（5 マス＝200px）：ジャンプでは届かない → 壁蹴りで登る
    fill(70, 75, 0, 1, '.'); fill(70, 75, 0, 0, '^');      // 広い穴（6 マス＝240px）：歩きのジャンプ（約 154px）では届かない → ダッシュジャンプ（約 363px）
    put(66, 2, 'C');
    fill(84, 94, 3, H - 2);                     // 低い天井（すき間 40px）：スライドでくぐる
    put(100, 2, 'C');
    // ボスの部屋（列 108〜134）：入ると後ろ（107）の柵が閉まり、倒すと前（135）の柵が開く（柵は runner_hard.js が map.extra に足す）
    put(144, 2, 'G');                           // コンビニの戸（ボスの部屋の先）
    return g.map(r => r.join(''));
  },
  // 弱い敵の置き場所 [種類, 列, 高さ（マス）, 向き]（名前・見た目は仮）
  enemies() {
    return [['walker', 19, 2, -1], ['flyer', 34, 6, -1], ['walker', 40, 2, -1], ['walker', 56, 7, -1], ['walker', 80, 2, -1], ['flyer', 97, 4, -1]];
  },
  // ボスの部屋：[入口の列, 出口の列]（柵は c0-1 と c1+1）・ボスの立つ列・どのボスか（RunnerBosses.BOSSES の id）
  arena() { return { c0: 108, c1: 134, bossC: 128, boss: null }; },   // 仮のボス（大きな雨坊主・仮）は雷殻の怪異に差し替えた
  gimmicks() { return {}; },
};

// 雷殻の怪異の面「高架下・都市送電区」：利用者の背景の絵 3 枚（assets/runner/koka_1〜3.webp：桜と鉄の足場の変電所・高架下の変電所・屋内の変圧器の広間）を左から並べた面
//  絵の 1px＝世界の 1px（2000×667 を半分で保存して 2 倍で描く）。世界の y ＝ 698 − 絵の y。1 枚＝50 マス・全部で 150 マス
//  床・鉄の足場・渡り廊下は「好きな高さの足場」（ledges）。足場の間の 稲妻の走る穴 へ落ちたら途中の印から
//  帯電する床（strips）：外の床の 3 か所で周期的に電気が流れる（流れる前にちらつく）。ボスの部屋は屋内の広間（マスの床・160）。部屋の上に「高電圧」の看板（踏みつけで壊れる・雷雲招来で帯電）
var RunnerHardStageKoka = RunnerHardStageKoka || {
  id: 'koka', name: '高架下・都市送電区', W: 150, H: 14, fallY: 40, art: ['koka_1', 'koka_2', 'koka_3'], artTop: 698,
  rows() {
    const W = this.W, H = this.H, g = Array.from({ length: H }, () => Array(W).fill('.'));
    const put = (c, cy, ch) => { if (c >= 0 && c < W && cy >= 0 && cy < H) g[H - 1 - cy][c] = ch; };
    const fill = (c0, c1, y0, y1, ch = '#') => { for (let c = c0; c <= c1; c++) for (let y = y0; y <= y1; y++) put(c, y, ch); };
    fill(0, 0, 0, H - 1); fill(W - 1, W - 1, 0, H - 1);
    put(2, 7, 'S'); put(26, 5, 'C'); put(52, 5, 'C'); put(92, 5, 'C');
    fill(100, W - 2, 0, 3);                       // 3 枚目：屋内の広間（床 160）。ボスの部屋（列 106〜120）
    put(145, 4, 'G');                             // 広間の右の戸
    return g.map(r => r.join(''));
  },
  ledges() {
    const A = [   // [絵の番号（0〜2）, x0, x1, 絵の y]
      [0, 0, 195, 445], [0, 195, 345, 518], [0, 335, 470, 482], [0, 550, 735, 553], [0, 535, 750, 413], [0, 815, 1005, 340], [0, 885, 985, 538], [0, 985, 2000, 538],
      [1, 0, 460, 538], [1, 545, 695, 545], [1, 655, 1245, 362], [1, 785, 935, 498], [1, 1020, 1250, 455], [1, 1250, 2000, 538],
    ];
    return A.map(([i, x0, x1, y]) => ({ x0: i * 2000 + x0, x1: i * 2000 + x1, y: 698 - y }));
  },
  // 送電区の敵：火花虫（時々火花をまとう）・碍子の盾（正面は防ぐ。後ろ・溜め斬り・雷突きで崩す）
  // 電線ねずみ（高い所を走り、真上で落ちる）・ぱちぱち玉（寄ってきて弾ける）。雨坊主・からかさは使わない
  enemies() { return [['nezumi', 12, 8, -1], ['crawler', 30, 5, -1], ['shield', 38, 5, -1], ['pachi', 44, 7, -1], ['crawler', 55, 5, -1], ['crawler', 59, 5, -1], ['nezumi', 64, 9, -1], ['shield', 70, 9, -1], ['pachi', 78, 7, -1], ['crawler', 84, 5, -1], ['shield', 96, 5, -1], ['pachi', 102, 6, -1], ['nezumi', 104, 8, -1]]; },
  arena() { return { c0: 106, c1: 120, bossC: 117, boss: 'raikaku', floorCy: 4 }; },
  // 隠しアイテム：お守り＝高い渡り廊下の右の上（跳んで届く）
  items() { return [{ id: 'koka_charm', kind: 'charm', x: 3180, y: 446 }]; },
  gimmicks() {
    return {
      strips: [{ c0: 28, c1: 32, cy: 3, period: 180, on: 80, off: 0 }, { c0: 38, c1: 42, cy: 3, period: 180, on: 80, off: 90 }, { c0: 84, c1: 89, cy: 3, period: 200, on: 90, off: 40 }],
      crumbles: [{ c0: 108, c1: 110, cy: 6, stable: true, arena: true }, { c0: 116, c1: 118, cy: 6, stable: true, arena: true }],
    };
  },
};
// 風斬の怪異の面「雨のビルの屋上」：利用者の背景の絵 3 枚（assets/runner/okujo_1〜3.webp：桜と鳥居の屋上・給水塔と社殿の屋上・社の長い屋上）を左から並べた面
//  絵の 1px＝世界の 1px（2000×667 を半分で保存して 2 倍で描く）。世界の y ＝ 595 − 絵の y。1 枚＝50 マス・全部で 150 マス
//  ビルの屋上・塔・渡り廊下・壁の張り出しは「好きな高さの足場」（ledges：上からだけ乗れる）。すき間（ビルの間）へ落ちたら途中の印から
//  突風（winds）：塔と塔の間で吹く。向かい風の間は押し戻される。ボスの部屋は 3 枚目の社の屋上（マスの床・160）
var RunnerHardStageOkujo = RunnerHardStageOkujo || {
  id: 'okujo', name: '雨のビルの屋上', W: 150, H: 14, fallY: 40, art: ['okujo_1', 'okujo_2', 'okujo_3'], artTop: 595,
  rows() {
    const W = this.W, H = this.H, g = Array.from({ length: H }, () => Array(W).fill('.'));
    const put = (c, cy, ch) => { if (c >= 0 && c < W && cy >= 0 && cy < H) g[H - 1 - cy][c] = ch; };
    const fill = (c0, c1, y0, y1, ch = '#') => { for (let c = c0; c <= c1; c++) for (let y = y0; y <= y1; y++) put(c, y, ch); };
    fill(0, 0, 0, H - 1); fill(W - 1, W - 1, 0, H - 1);
    put(3, 5, 'S'); put(41, 5, 'C'); put(53, 5, 'C'); put(92, 5, 'C');
    fill(100, W - 2, 0, 3);                       // 3 枚目：社の長い屋上（床 160）。ボスの部屋（列 103〜117）
    put(126, 4, 'G');                             // 社殿の前（コンビニへの近道の戸・仮）
    return g.map(r => r.join(''));
  },
  ledges() {
    const A = [   // [絵の番号（0〜2）, x0, x1, 絵の y]
      [0, 0, 455, 435], [0, 555, 765, 397], [0, 765, 915, 397], [0, 900, 1120, 320], [0, 950, 1043, 443], [0, 1064, 1121, 374], [0, 1210, 1410, 400], [0, 1214, 1300, 474], [0, 1435, 2000, 435],
      [1, 0, 385, 435], [1, 385, 570, 435], [1, 565, 775, 282], [1, 654, 731, 421], [1, 726, 789, 343], [1, 895, 1080, 160], [1, 928, 1007, 365], [1, 1007, 1078, 290], [1, 1090, 1410, 400], [1, 1410, 1540, 410], [1, 1530, 2000, 435],
    ];
    return A.map(([i, x0, x1, y]) => ({ x0: i * 2000 + x0, x1: i * 2000 + x1, y: 595 - y }));
  },
  // 屋上の敵：瓦投げ（屋根から放物線で瓦）・風凧（空から斜め下へ風の刃）
  // つむじ坊（吸い寄せる竜巻）・鳥居烏（2 羽で組・真下を通ると急降下）。雨坊主・からかさは使わない
  enemies() { return [['karasu', 14, 9, -1], ['karasu', 16, 9, -1], ['kite', 22, 10, -1], ['tsumuji', 37, 5, -1], ['thrower', 44, 5, -1], ['karasu', 48, 8, -1], ['karasu', 50, 8, -1], ['thrower', 66, 9, -1], ['kite', 74, 12, -1], ['thrower', 80, 6, -1], ['tsumuji', 86, 6, -1], ['kite', 92, 11, -1], ['tsumuji', 101, 4, -1]]; },
  arena() { return { c0: 103, c1: 117, bossC: 114, boss: 'kazegiri', floorCy: 4 }; },
  // 隠しアイテム（世界の px・足もと）：お守り＝高い塔のてっぺん（張り出しを伝って登る）・予備のドリンク＝最初の塔の屋上
  items() { return [{ id: 'okujo_charm', kind: 'charm', x: 2990, y: 435 }, { id: 'drink', kind: 'drink', x: 1010, y: 275 }]; },
  gimmicks() {
    return { winds: [{ c0: 8, c1: 15, dir: -1, period: 220, on: 100, off: 0, force: 5 }, { c0: 69, c1: 79, dir: -1, period: 240, on: 110, off: 60, force: 3.2 }, { c0: 84, c1: 98, dir: 1, period: 200, on: 110, off: 30, force: 2.0 }] };
  },
};
// 濁流の怪異の面「排水路・増水した市街地」：利用者の背景の絵 3 枚（assets/runner/haisui_1〜3.webp：外の排水機場・ポンプ室の中・水門の広間）を左から並べた面
//  絵の 1px＝世界の 1px（絵は 2000×667。半分の大きさで保存して 2 倍で描く）。世界の y ＝ 605 − 絵の y。1 枚＝50 マス・全部で 150 マス
//  足場は絵の通り：岸壁・水門の床はマス（#）、マスに乗らない高さの柱・張り出しは「好きな高さの足場」（ledges：上からだけ乗れる）
//  水（絵の y 520 あたり＝世界の 85）より下へ落ちたら、穴に落ちたのと同じ（途中の印から）。増水（floods）で水位が上がる間は、高い足場へ
var RunnerHardStageHaisui = RunnerHardStageHaisui || {
  id: 'haisui', name: '排水路・増水した市街地', W: 150, H: 14, fallY: 70, art: ['haisui_1', 'haisui_2', 'haisui_3'], artTop: 605,
  rows() {
    const W = this.W, H = this.H, g = Array.from({ length: H }, () => Array(W).fill('.'));
    const put = (c, cy, ch) => { if (c >= 0 && c < W && cy >= 0 && cy < H) g[H - 1 - cy][c] = ch; };
    const fill = (c0, c1, y0, y1, ch = '#') => { for (let c = c0; c <= c1; c++) for (let y = y0; y <= y1; y++) put(c, y, ch); };
    fill(0, 0, 0, H - 1); fill(W - 1, W - 1, 0, H - 1);
    fill(1, 8, 0, 3); put(3, 4, 'S');              // 1 枚目：左の岸壁（床 160）
    fill(40, 57, 0, 4); put(45, 5, 'C');           // 1 枚目の右の岸壁 〜 2 枚目の左の床（床 200）
    fill(64, 71, 5, 5); put(67, 6, 'C');           // 2 枚目：まん中の作業台（床 240）
    fill(108, W - 2, 0, 3); put(108, 4, 'C');      // 3 枚目：水門の広間（床 160）。ボスの部屋（列 111〜125）
    put(136, 4, 'G');
    return g.map(r => r.join(''));
  },
  // 好きな高さの足場（世界の px）：絵の柱・張り出し・岸壁の上の縁
  ledges() {
    return [
      { x0: 590, x1: 750, y: 137 }, { x0: 835, x1: 955, y: 110 }, { x0: 1000, x1: 1180, y: 165 }, { x0: 1300, x1: 1435, y: 203 }, { x0: 1578, x1: 1600, y: 200 },   // 1 枚目：水の中の柱・右の岸壁の縁
      { x0: 2345, x1: 2475, y: 175 }, { x0: 2895, x1: 3065, y: 170 }, { x0: 3180, x1: 3270, y: 215 }, { x0: 3285, x1: 3410, y: 177 }, { x0: 3405, x1: 4000, y: 230 },   // 2 枚目
      { x0: 4000, x1: 4320, y: 180 },                                                                       // 3 枚目：左の一段高い床
    ];
  },
  // 排水路の敵：泥がえる（跳ねて寄ってくる）・排水の目（開いた時だけ効く。水の玉を噴き上げる）
  // ごみ袋坊（斬ると分かれる）・しぶき鯉（水面から跳ぶ。増水で高く）。雨坊主・からかさは使わない
  enemies() { return [['gomi', 6, 4, -1], ['koi', 22, 2.125, -1], ['spout', 27, 5, -1], ['koi', 34, 2.125, -1], ['hopper', 50, 6, -1], ['spout', 61, 6, -1], ['gomi', 69, 6, -1], ['spout', 75, 6, -1], ['koi', 80, 2.125, -1], ['hopper', 86, 7, -1], ['gomi', 104, 6, -1]]; },
  arena() { return { c0: 111, c1: 125, bossC: 122, boss: 'dakuryu', floorCy: 4 }; },
  // 隠しアイテム：お守り＝コンビニの戸の先、ひびの入った壁（溜め斬りで壊す）の奥
  items() { return [{ id: 'haisui_charm', kind: 'charm', x: 144 * 40 + 20, y: 160 }]; },
  cracks() { return [{ c: 139, cy0: 4, cy1: 13 }]; },
  gimmicks() {
    return {
      floods: [{ c0: 9, c1: 39, base: 85, max: 70, period: 340, on: 170, off: 0 }, { c0: 58, c1: 85, base: 85, max: 100, period: 320, on: 160, off: 120 }],
      crumbles: [{ c0: 113, c1: 115, cy: 6, stable: true, arena: true }, { c0: 121, c1: 123, cy: 6, stable: true, arena: true }],   // 部屋の高い足場（大波から逃げる）
    };
  },
};
// ボスの面の表（BOSSES の stage → 面）。雨の住宅街は、教えていた仮のボスを差し替えたので今はどのボスの面でもない（残してある）
var RunnerHardStages = RunnerHardStages || { jutaku: RunnerHardStage, koka: RunnerHardStageKoka, okujo: RunnerHardStageOkujo, haisui: RunnerHardStageHaisui };

registerMinigame({
  id: 'runner_hard', icon: '☔', name: '買い出しダッシュ（高難易度版・試作）', genre: 'アクション', bgm: 'mg_runner',
  desc: '試作：横スクロールのアクション。走る・跳ぶ・ダッシュ・壁蹴り・傘で斬って、雨の町をコンビニまで。ボスを倒すと技を覚える。',
  effect: '育児ストレス↓ 精神↑ ／ 疲労+8 約40分',
  help: '←→:移動 Z:ジャンプ X:攻撃（長押しで溜め） C:ダッシュ ↓:スライド（技はボスを倒して覚える）',
  start(body, mg) {
    const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a, b) => a + Math.random() * (b - a);
    // ── 記録（gs.runnerHard。通常版の gs.runnerData には触らない） ──
    if (!gs.runnerHard || typeof gs.runnerHard !== 'object') gs.runnerHard = { v: 1, beaten: [], moves: [], proto: { plays: 0, clears: 0, bestTime: 0 } };
    let REC = gs.runnerHard; if (!REC.proto) REC.proto = { plays: 0, clears: 0, bestTime: 0 };

    const cv = document.createElement('canvas'); cv.className = 'rh-cv'; cv.tabIndex = 0; body.appendChild(cv);
    const cx = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1, sc = 1, VW = 0, VH = 560;
    function resize() {
      const r = body.getBoundingClientRect();
      W = Math.max(240, Math.floor(r.width)); H = Math.max(240, Math.floor(r.height));
      dpr = Math.min(3, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
      sc = Math.min(H / 560, W / 520); VW = W / sc; VH = H / sc;   // 縦の 560（14 マス）は必ず入れ、横も最低 520 は見せる（縦長のスマホでは上に空が広がる）
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (!mg._ended) resize(); }) : null;
    // 全画面（高難易度版だけ）：本編の 480px の枠を外して窓いっぱいに使う（上の .mg-body.mg-runner_hard）。さらに「全画面」ボタンでアドレスバーなども隠す
    //  スマホは全画面の間 横向きに固定を試みる（できない端末はそのまま）。全画面の仕組みが無い端末（iPhone の Safari など）ではボタンを出さない。終わると戻す
    const scr = document.getElementById('mg-screen'), hd = scr && scr.querySelector('.mini-hd');
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
    const fsOK = !!(scr && (scr.requestFullscreen || scr.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
    let fsBtn = null;
    const fsLabel = () => { if (!fsBtn) return; const t2 = fsEl() ? '全画面を戻す' : '全画面'; fsBtn.title = t2; fsBtn.setAttribute('aria-label', t2); fsBtn.textContent = (typeof matchMedia !== 'undefined' && matchMedia('(max-width: 480px)').matches) ? '⛶' : '⛶ ' + t2; };   // 幅の狭いスマホは印だけ
    function fsExit() { try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {} if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (_) {} } }
    function fsToggle() {
      if (fsEl()) { fsExit(); return; }
      try { const r = (scr.requestFullscreen || scr.webkitRequestFullscreen).call(scr, { navigationUI: 'hide' }); if (r && r.then) r.then(() => { if (screen.orientation && screen.orientation.lock && matchMedia('(pointer: coarse)').matches) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => {}); } catch (_) {}
    }
    if (fsOK && hd) { fsBtn = document.createElement('button'); fsBtn.type = 'button'; fsBtn.className = 'rh-fs'; fsBtn.addEventListener('click', e => { e.stopPropagation(); fsToggle(); setTimeout(() => cv.focus(), 50); }); hd.appendChild(fsBtn); fsLabel(); document.addEventListener('fullscreenchange', fsLabel); document.addEventListener('webkitfullscreenchange', fsLabel); }

    // ── 面（試しの 1 面）：区間ごとに組み立てる（1 マス 40px・縦 14 マス＝560）。上の行が高い所
    //  # 床・壁　= 上からだけ乗れる床（店のひさし）　^ とげ（割れた植木鉢の破片）　S 始まり　C 途中の印　G コンビニの戸
    //  通れることは tests/runner-hard-stage.test.mjs で自機を動かして確かめる
    // 面はボスを選んでから決まる（ボスの表の stage → RunnerHardStages）。読み込みの時は、選択画面の最初のボスの面を後ろに見せる
    let STAGE = RunnerHardStage, ROWS = STAGE.rows(), GM = null, BSPR = {};   // ボスのドット絵（id → { img, F }）
    const stageOf = d => RunnerHardStages[d && d.stage] || RunnerHardStage;
    let act = null, map = null, B = null, C = null, E = null, foes = [], kills = 0, hitStop = 0, acc = 0, prevIn = {};
    let BZ = null, boss = null, AR = null, arenaOn = false, selIdx = 0, learnedNow = null;
    // 隠しボス（風邪菌・仮）：CZ＝cold.js の部屋・cboss＝本体・infect＝感染ゲージ（0〜100）・coldRes＝'win'/'lose'・coldOnly＝選択画面から直接
    let CZ = null, cboss = null, infect = 0, infF = 0, coldRes = null, coldOnly = false, story = null, coldFirst = false;
    const coldRec = () => (REC.cold = REC.cold || { seen: false, wins: 0, losses: 0, last: null });
    const selList = () => RunnerBosses.visible().concat(REC.cold && REC.cold.seen ? [RunnerBosses.BOSSES.find(b => b.id === 'cold')] : []);
    let spawn = { x: 0, y: 0 }, check = { x: 0, y: 0 }, goal = { x: 0, y: 0 };

    // ── 状態 ──
    let phase = 'load', phaseT = 0, t = 0, hp = 5, falls = 0, hurts = 0, runTime = 0, outcome = null, committed = false, camX = 0, camY = 0, shake = 0, flash = 0, banner = null;
    // 難しさ（ミニゲームの選択画面の「やさしい・ふつう・むずかしい」）。むずかしい＝受け取った数値のまま（元の作品の形）
    const DIFF = typeof mgDifficulty === 'function' ? mgDifficulty() : 'normal';
    const DFT = {
      easy: { hp: 7, boss: .75, phys: { wallStickF: 14, coyoteF: 6, bufferF: 6, invulF: 95, invulBigF: 120 } },
      normal: { hp: 5, boss: 1, phys: { wallStickF: 10, coyoteF: 4, bufferF: 4, invulF: 80, invulBigF: 105 } },
      hard: { hp: 4, boss: 1.25, phys: {} },
    }; let DF = DFT[DIFF] || null;
    // 自機の動きは X4 の値（act.js の X4。ユーザーの解析メモ）に、難しさの調整を重ねる（むずかしい＝メモの値のまま）
    const physOf = df => Object.assign({}, typeof RunnerAct !== 'undefined' ? RunnerAct.X4 : {}, df ? df.phys : {});
    // 傘の耐久の上限：難しさの値 ＋ 面で見つけたお守りの数（隠しアイテム）
    const charms = () => Object.keys(REC.items || {}).filter(k => /_charm$/.test(k) && REC.items[k]).length;
    let HP_MAX = (DF ? DF.hp : 5) + charms(); hp = HP_MAX;
    let drinkUsed = false;
    // 遊びに効く乱数（のど飴を落とすか）は種から作る（デモを同じに再生するため）。見た目の乱数（粒・揺れ）は Math.random のまま
    let seed = 1; const grng = () => { seed = (seed + 0x6D2B79F5) | 0; let z = Math.imul(seed ^ (seed >>> 15), 1 | seed); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
    // ── 入力の記録と再生（デモ）：ユーザーの解析メモの「始めの状態＋乱数の種＋入力と続くこま数」の形 ──
    //   記録：面を遊ぶ間、1 こまごとの入力（7 つのボタンのビット）を [ビット, 続くこま数（最大 255）] に詰める。クリアしたら最後の記録として残す（gs.runnerHard.demo）
    //   再生：説明の画面でしばらく（12 秒）何も押さないと、記録を本物の入力と同じ入口から流す（リプレイ）。何か押すと終わる。記録が無ければ流さない
    //   ゲームの処理（act・技・敵・ボス・仕掛け）は決まった計算だけなので、始めの状態がそろえば同じに動く
    const DEMO_BITS = ['l', 'r', 'j', 'd', 'dn', 'atk', 'up'], DEMO_MAX = 4000, DEMO_IDLE = 12;
    const packIn = o => DEMO_BITS.reduce((v, k, i) => v | (o[k] ? 1 << i : 0), 0), unpackIn = v => { const o = {}; DEMO_BITS.forEach((k, i) => { o[k] = !!(v & (1 << i)); }); return o; };
    let rec = null, demo = null, demoBuilt = null, REAL = null, demoEnd = null;                                             // 予備のドリンク：1 回の遊びで 1 度だけ
    const P = []; for (let i = 0; i < 160; i++) P.push({ a: false, x: 0, y: 0, vx: 0, vy: 0, l: 0, m: 1, c: '#fff', s: 2, g: 0 });
    function emit(x, y, vx, vy, l, c, s, g) { for (const p of P) if (!p.a) { Object.assign(p, { a: true, x, y, vx, vy, l, m: l, c, s, g }); return; } }
    const RN = 180, rx = new Float32Array(RN), ry = new Float32Array(RN), rl = new Float32Array(RN), rv = new Float32Array(RN);
    function initRain() { for (let i = 0; i < RN; i++) { rx[i] = Math.random() * (VW + 120); ry[i] = Math.random() * VH; rl[i] = 9 + Math.random() * 12; rv[i] = 620 + Math.random() * 320; } }

    // ── 効果音（通常版と同じく合成。AUDIO_SET.se に従う） ──
    function actx() { if (typeof AU === 'undefined' || typeof AUDIO_SET === 'undefined' || !(AUDIO_SET.se > 0)) return null; try { AU.init(); } catch (e) {} const c = AU.ctx; if (c && c.state === 'suspended') c.resume().catch(() => {}); return c; }
    function blip(type, f0, f1, dur, g) { const c = actx(); if (!c) return; const t0 = c.currentTime, o = c.createOscillator(), v = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur); v.gain.setValueAtTime(.0001, t0); v.gain.linearRampToValueAtTime(g * AUDIO_SET.se, t0 + .008); v.gain.exponentialRampToValueAtTime(.0001, t0 + dur); o.connect(v); v.connect(AU.out || c.destination); o.start(t0); o.stop(t0 + dur + .02); }
    const SE = { swing: big => { blip('sawtooth', big ? 900 : 1300, big ? 300 : 500, big ? .16 : .1, .05); }, hit: dead => { blip('square', dead ? 180 : 260, dead ? 60 : 140, dead ? .22 : .09, .12); }, jump: () => blip('triangle', 420, 760, .12, .12), dash: () => blip('sawtooth', 160, 90, .14, .05), kick: () => blip('square', 300, 620, .1, .07), land: () => blip('sine', 140, 70, .08, .12), hurt: () => blip('square', 220, 90, .25, .1), slide: () => blip('sawtooth', 120, 80, .2, .04), check: () => { blip('sine', 660, 0, .12, .09); setTimeout(() => blip('sine', 990, 0, .2, .08), 90); }, clear: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip('triangle', f, 0, .25, .1), i * 110)), zap: () => { blip('sawtooth', 1800, 200, .3, .05); blip('square', 90, 60, .3, .06); }, block: () => { blip('square', 1500, 1200, .06, .07); blip('triangle', 2400, 0, .12, .04); }, warn: () => { for (let i = 0; i < 6; i++) setTimeout(() => blip('square', i % 2 ? 620 : 880, 0, .22, .07), i * 380); },
      charge: lv => { blip('sine', lv > 1 ? 880 : 520, lv > 1 ? 1760 : 1040, .18, .07); if (lv > 1) setTimeout(() => blip('triangle', 1320, 2640, .16, .05), 70); }, chargeRel: lv => { blip('sawtooth', lv > 1 ? 700 : 900, 120, .3, .09); blip('square', 160, 60, .3, .06); },
      item: () => [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => blip('square', f, 0, .14, .07), i * 70)), heal: () => { blip('sine', 660, 990, .12, .08); },
      tick: () => blip('square', 1400, 0, .03, .04),
      weak: () => { blip('square', 1200, 300, .18, .1); blip('sawtooth', 220, 55, .4, .09); setTimeout(() => blip('triangle', 1600, 2400, .12, .07), 60); } };

    // ── 入力：キーボード・ゲームパッド・画面のボタン ──
    const K = { l: false, r: false, j: false, d: false, dn: false, atk: false, up: false };
    const keyMap = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', z: 'j', Z: 'j', ' ': 'j', ArrowUp: 'up', w: 'up', W: 'up', c: 'd', C: 'd', Shift: 'd', ArrowDown: 'dn', s: 'dn', S: 'dn', x: 'atk', X: 'atk' };
    mg.onKey(e => {
      const k = keyMap[e.key]; if (!k) { if (e.key === 'Enter' && e.type === 'keydown') advance(); return; }
      e.preventDefault(); K[k] = e.type === 'keydown';
      if (e.type === 'keydown' && (k === 'j' || k === 'atk') && !e.repeat) advance();
      if (e.type === 'keydown' && phase === 'select' && (k === 'l' || k === 'r')) selIdx = (selIdx + (k === 'r' ? 1 : -1) + selList().length) % selList().length;
    });
    function padInput() {
      const o = { l: false, r: false, j: false, d: false, dn: false, atk: false, up: false };
      // コントローラーは入力管理（input/input-manager.js の INPUT）経由で読む。論理ボタン（A＝下 B＝右 X＝左 Y＝上…）を標準配置の番号に戻して使う
      const S = (typeof INPUT !== 'undefined' && INPUT.state && INPUT.state.connected) ? INPUT.state : null;
      const NUM = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'SELECT', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
      const sw = typeof INPUT !== 'undefined' && INPUT.confirmEast && INPUT.confirmEast();   // 決定ボタンを右にしている時は A と B を入れ替える
      for (const g of S ? [S] : []) {
        const b = i => { let n = NUM[i]; if (sw && (n === 'A' || n === 'B')) n = n === 'A' ? 'B' : 'A'; return !!g.buttons[n]; }, ax = g.axes.LX || 0, ay = g.axes.LY || 0;
        o.l = o.l || b(14) || ax < -.4; o.r = o.r || b(15) || ax > .4; o.dn = o.dn || b(13) || ay > .6; o.up = o.up || b(12) || ay < -.6;
        o.j = o.j || b(0); o.atk = o.atk || b(2) || b(3); o.d = o.d || b(1) || b(5) || b(7);   // A ジャンプ・X（Y）攻撃・B（RB・RT）ダッシュ
        if (b(0) && !padPrevA) advance(); padPrevA = b(0);
        const lr = (b(15) || ax > .5) - (b(14) || ax < -.5); if (phase === 'select' && lr && !padPrevLR) selIdx = (selIdx + lr + selList().length) % selList().length; padPrevLR = lr;   // 選択画面：十字・スティックで選ぶ
      }
      return o;
    }
    let padPrevA = false, padPrevLR = 0, selRects = [];   // selRects：選択画面のカードの場所（画面の座標。タップで選ぶ）
    // 画面のボタン（スマホ）：左下に ← →、右下に ジャンプ・ダッシュ・スライド。複数の指に対応
    const touches = new Map(); let showTouch = (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
    const btns = () => { const r = 34, y = VH - 58; return [{ k: 'l', x: 52, y, r, lab: '◀' }, { k: 'r', x: 132, y, r, lab: '▶' }, { k: 'up', x: 92, y: y - 126, r: 24, lab: '▲' }, { k: 'dn', x: 92, y: y - 66, r: 26, lab: '▼' }, { k: 'd', x: VW - 212, y: y + 4, r: 30, lab: 'ダッシュ' }, { k: 'atk', x: VW - 136, y: y - 4, r: 34, lab: '攻撃' }, { k: 'j', x: VW - 58, y: y - 30, r: 38, lab: 'ジャンプ' }]; };
    function touchKeys() { const o = { l: false, r: false, j: false, d: false, dn: false, atk: false, up: false }; for (const p of touches.values()) for (const b of btns()) if (Math.hypot(p.x - b.x, p.y - b.y) < b.r + 14) o[b.k] = true; return o; }
    const toV = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / sc, y: (e.clientY - r.top) / sc }; };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); if (e.pointerType === 'touch') showTouch = true;
      if (phase === 'select') { const v = toV(e), i = selRects.findIndex(r => v.x >= r.x0 && v.x <= r.x1 && v.y >= r.y0 && v.y <= r.y1); if (i >= 0 && i !== selIdx) { selIdx = i; return; } }   // 別のカードを押すと選ぶ・選んでいるカード（か、カードの外）を押すと行く
      if (advance()) return; try { cv.setPointerCapture(e.pointerId); } catch (_) {} touches.set(e.pointerId, toV(e)); });
    cv.addEventListener('pointermove', e => { if (touches.has(e.pointerId)) touches.set(e.pointerId, toV(e)); });
    const up = e => touches.delete(e.pointerId); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', e => e.preventDefault());
    function readInput() { const p = padInput(), tch = showTouch ? touchKeys() : {}; const o = {}; for (const k of ['l', 'r', 'j', 'd', 'dn', 'atk', 'up']) o[k] = !!(K[k] || p[k] || tch[k]); return o; }

    // ── 流れ ──
    function advance() {
      if (demo) { endDemo(); return true; }
      if (phase === 'intro' && phaseT > .4) { phase = 'select'; phaseT = 0; return true; }
      if (phase === 'select' && phaseT > .3) { const d = selList()[selIdx]; if (d && d.id === 'cold') { coldOnly = true; committed = true; coldStory(true); return true; } build(stageOf(d)); phase = 'ready'; phaseT = 0; banner = { t: 0, txt: 'STAGE　' + STAGE.name }; return true; }
      if (phase === 'story' && phaseT > .3) { story.i++; phaseT = 0; if (story.i >= story.lines.length) story.then(); return true; }
      if (phase === 'coldend' && phaseT > 1.2) { finish(); return true; }
      if (phase === 'learn' && phaseT > .8) { finishLearn(); return true; }
      if (phase === 'clear' && phaseT > 1.6) { if (RunnerBosses.coldUnlocked(REC.beaten) && !coldRec().seen && typeof RunnerCold !== 'undefined') coldStory(false); else finish(); return true; }
      if (phase === 'over' && phaseT > 1.2) { finish(); return true; }
      return phase !== 'play';
    }
    function finish() { if (!mg._ended) mg.end(outcome || 'quit'); }
    function commit() {
      if (demo) return;
      if (committed) return; committed = true;
      if (outcome === 'clear' && rec && !CZ && rec.data.length && rec.data.length < DEMO_MAX) { recFlush(); REC.demo = { v: 1, stage: rec.stage, diff: rec.diff, moves: rec.moves, beaten: rec.beaten, items: rec.items, hpMax: rec.hpMax, seed: rec.seed, data: rec.data, time: Math.round(runTime * 10) / 10 }; }   // クリアした走りを記録（次からデモで流れる）
      const R = REC.proto; R.plays = (R.plays | 0) + 1;
      if (outcome === 'clear') { R.clears = (R.clears | 0) + 1; if (!R.bestTime || runTime < R.bestTime) R.bestTime = Math.round(runTime * 10) / 10; }
    }
    function respawn() { B = act.body(check.x, check.y, 1); B.invul = 60; bossIntro = 0; if (arenaOn && boss && !boss.dead) { arenaOn = false; setGates(false); boss = spawnBoss(); BZ.shots.length = 0; } }
    function spawnBoss() { const e = BZ.spawn(AR.boss, AR.bossC * map.tile + map.tile / 2, AR.floor, AR); e.hp = e.hpMax = Math.round(e.hpMax * (DF ? DF.boss : 1)); return e; }
    function damage(n, why) {
      hp -= n; hurts++; flash = .8; shake = .3; SE.hurt(); if (mg.buzz) try { mg.buzz(40); } catch (_) {}
      if (hp <= 0 && REC.items && REC.items.drink && !drinkUsed) { drinkUsed = true; hp = HP_MAX; banner = { t: 0, txt: '予備のドリンク！　傘が直った' }; SE.item(); for (let i = 0; i < 24; i++) emit(B.x, B.y + 30, rnd(-160, 160), rnd(40, 260), .6, i % 2 ? '#ffe070' : '#7afff0', 2.5, 300); return; }
      if (hp <= 0) { hp = 0; phase = 'over'; phaseT = 0; outcome = 'down'; commit(); }
    }

    // ── 隠しボス：看病の場面 → WARNING → 戦い → 結末（台詞は利用者の指示のまま。ト書きは（ ）） ──
    const N = txt => ({ who: '', txt }), D = txt => ({ who: 'だんのうら', txt });
    function say(lines, then) { story = { lines, i: 0, then }; phase = 'story'; phaseT = 0; }
    function coldStory(short) {
      const tail = [N('（子どもの熱は下がり、少しずつ元気になってきた）'), D('よかったわぁ。ようやく元気になってきたじゃない'), D('……へっくしゅん！'), D('……あら？')];
      say(short ? tail : [N('（帰宅。冷却シートを貼って、プリンは冷蔵庫に。今夜はずっと、そばにいる）'), N('── 数日後 ──')].concat(tail), () => { phase = 'warning'; phaseT = 0; SE.warn(); });
    }
    function startCold() {
      // 家の絵（assets/runner/home.webp・2000×667：雨の夜の 2 階建ての家の断面）が読めていれば、絵の通りの 50 マスの家。1 階の縁側（床 80）・2 階の床（342）・右の階段（段の足場）。読めなければ 1 画面の部屋
      const HOME = !!ART.home, H = ROWS.length, W = HOME ? 50 : clamp(Math.floor(VW / 40), 13, 34), rows = [];   // 1 画面に収まる部屋（縦長のスマホで 13 マス・横長で 15 マスほど）
      for (let r = 0; r < H; r++) { const cy = H - 1 - r; let row = cy <= 1 ? '#'.repeat(W) : '#' + '.'.repeat(W - 2) + '#'; if (HOME && cy > 1) row = '####' + '.'.repeat(W - 8) + '####'; rows.push(row); }   // 家の外（庭・道）は壁
      map = RunnerAct.makeMap(rows); const T = map.tile;
      if (HOME) for (const [x0, x1, y] of [[330, 1590, 342], [1760, 1850, 150], [1690, 1770, 220], [1615, 1700, 290]]) map.ledges.push({ x0, x1, y });   // 2 階の床・階段の段（世界の y ＝ 620 − 絵の y）
      act = RunnerAct.make({ map, phys: physOf(DF), airDash: () => !!C && C.usable('kazebashiri') }); C = RunnerCombat.make(act, { learned: REC.moves || [] });
      foes = []; boss = null; arenaOn = false; B = act.body((HOME ? 6 : 3) * T + T / 2, 2 * T, 1); B.invul = 60; lastState = B.state;
      CZ = RunnerCold.make({ x0: (HOME ? 4 : 1) * T, x1: (W - (HOME ? 4 : 1)) * T, floor: 2 * T }); CZ.W = W; CZ.home = HOME; cboss = CZ.spawn(HOME ? 19 * T : (W - 4) * T);
      cboss.hp = cboss.hpMax = Math.round(cboss.hpMax * (DF ? DF.boss : 1));
      infect = 0; infF = 0; camX = 0; camY = 0; hitStop = 0; acc = 0;
      const R = coldRec(); coldFirst = !R.seen; R.seen = true;
      phase = 'play'; phaseT = 0; banner = { t: 0, txt: 'ボス　' + RunnerBosses.BOSSES.find(b => b.id === 'cold').name };
    }
    function addInfect(n) {
      infect = Math.min(100, infect + n); hurts++; flash = .8; shake = .3; SE.hurt(); if (mg.buzz) try { mg.buzz(40); } catch (_) {}
      if (infect >= 100) coldEnd('lose');
    }
    function coldEnd(res) {
      if (coldRes) return; coldRes = res; const R = coldRec(); R.last = res; if (res === 'win') R.wins = (R.wins | 0) + 1; else R.losses = (R.losses | 0) + 1;
      if (coldOnly) outcome = 'cold';
      if (res === 'win') say([N('（翌朝）'), D('ふふん、そう簡単に倒れてられないのよ！'), N('（子どもは、すっかり元気になっている）')], () => { phase = 'coldend'; phaseT = 0; SE.clear(); });
      else say([N('（翌朝。子どもは元気になったのに、布団で寝込んでいるのは――）'), D('……今度はあたしが風邪ひいたわ……'), N('（元気になった子どもが、枕元にやってきた）')], () => { phase = 'coldend'; phaseT = 0; });
    }
    // 戦いの 1 こま（自機の動きの後）
    function coldFrame() {
      CZ.step(cboss, B); CZ.stepOthers(B);
      if (cboss.ev && cboss.ev.includes('form2')) { banner = { t: 0, txt: '第 2 形態（激昂・本気）' }; SE.warn(); shake = Math.max(shake, .5); }
      const hb = C.hitbox(B), ov = RunnerCombat.overlap;
      if (hb) {
        if (!cboss.dead && ov(hb, CZ.box(cboss)) && C.tryHit(B, cboss) && CZ.hurt(cboss, hb.dmg)) { hitStop = Math.max(hitStop, hb.hitstop + 1); shake = Math.max(shake, .15); SE.hit(cboss.dead); for (let i = 0; i < 10; i++) emit(cboss.x, cboss.y, rnd(-180, 180), rnd(-120, 180), .4, i % 2 ? '#c8ff8a' : '#00e8c8', 2.4, 300); if (cboss.dead) { shake = .6; SE.clear(); } }
        for (const m of CZ.minis) if (!m.dead && ov(hb, CZ.miniBox(m)) && C.tryHit(B, m) && CZ.hurtMini(m)) { SE.hit(true); for (let i = 0; i < 6; i++) emit(m.x, m.y + 8, rnd(-120, 120), rnd(20, 160), .3, '#9ad860', 2, 400); }
      }
      for (const sh of C.shots) { const sb = C.shotBox(sh);
        if (!cboss.dead && ov(sb, CZ.box(cboss)) && C.shotHit(sh, cboss) && CZ.hurt(cboss, sb.dmg)) { hitStop = Math.max(hitStop, 4); SE.hit(cboss.dead); if (cboss.dead) { shake = .6; SE.clear(); } }
        for (const m of CZ.minis) if (!m.dead && ov(sb, CZ.miniBox(m)) && C.shotHit(sh, m) && CZ.hurtMini(m)) SE.hit(true); }
      if (cboss.dead) { if (cboss.deadF > 60) coldEnd('win'); return; }
      if (++infF >= 120) { infF = 0; infect = Math.max(0, infect - 1); }   // 少しずつ治る
      if (B.invul <= 0 && B.state !== 'hurt') {
        const pb = act.box(B), I = RunnerCold.COLD.infect; let hit = null, n = 0;
        if (ov(pb, CZ.box(cboss))) { hit = cboss.x; n = I.touch; }
        if (hit === null) for (const sh of CZ.shots) if (!(sh.wait > 0) && ov(pb, CZ.shotBox(sh))) { hit = sh.x; n = I.shot; sh.life = 0; break; }
        if (hit === null) for (const m of CZ.minis) if (!m.dead && ov(pb, CZ.miniBox(m))) { hit = m.x; n = I.mini; break; }
        if (hit === null) for (const m of CZ.mists) if (ov(pb, CZ.mistBox(m))) { hit = m.x; n = I.mist; break; }
        if (hit !== null) { B.atk = null; act.hurt(B, hit < B.x ? -1 : 1, n === I.touch); addInfect(n); }
      }
    }

    // ── 面を作る ──
    function build(st) {
      if (st) { STAGE = st; ROWS = STAGE.rows(); }
      checks.length = 0; foes = []; boss = null; arenaOn = false; kills = 0;
      map = RunnerAct.makeMap(ROWS.map(r => r.replace(/[SCG]/g, '.')));
      if (STAGE.ledges) for (const L of STAGE.ledges()) map.ledges.push(L);   // 好きな高さの足場（背景の絵に合わせる面）
      const T = map.tile, Hh = ROWS.length;
      ROWS.forEach((row, r) => { for (let c = 0; c < row.length; c++) { const ch = row[c], p = { x: c * T + T / 2, y: (Hh - 1 - r) * T }; if (ch === 'S') spawn = p; if (ch === 'G') goal = p; if (ch === 'C') (checks.push(p)); } });
      // 印の足もとを床まで下ろす
      const drop = p => { const y0 = p.y; let y = p.y; while (y > 0 && !map.solid(Math.floor(p.x / T), Math.floor((y - 1) / T))) y -= T; p.y = Math.max(0, Math.ceil(y / T) * T);
        for (const L of map.ledges) if (L.y <= y0 + 0.01 && L.y > p.y && p.x > L.x0 && p.x < L.x1) p.y = L.y; };   // 好きな高さの足場の上にも置ける
      [spawn, goal, ...checks].forEach(drop);
      act = RunnerAct.make({ map, phys: physOf(DF), airDash: () => !!C && C.usable('kazebashiri') }); C = RunnerCombat.make(act, { learned: REC.moves || [] }); E = RunnerEnemies.make(map, { waterAt: x => { if (!GM) return null; for (const fl of GM.floods) if (x >= fl.c0 * map.tile && x <= (fl.c1 + 1) * map.tile) return GM.surface(fl); return null; } }); bossIntro = 0;
      foes = STAGE.enemies().map(([type, c, cy, face]) => E.spawn(type, c * T + T / 2, cy * T, face));
      GM = RunnerGimmicks.make(map, STAGE.gimmicks ? STAGE.gimmicks() : {});
      // 隠しアイテム（お守り・予備のドリンク）：取った物は記録に残り、次からは出ない。ひびの入った壁（溜め斬りでだけ壊れる）
      items = (STAGE.items ? STAGE.items() : []).filter(it => !(REC.items && REC.items[it.id])).map(it => Object.assign({ got: false }, it));
      cracks = (STAGE.cracks ? STAGE.cracks() : []).map(k => Object.assign({ broken: false }, k)); for (const k of cracks) for (let cy = k.cy0; cy <= k.cy1; cy++) map.extra.add(k.c + ',' + cy);
      drops = [];
      BZ = RunnerBosses.make(map, { rng: grng }); const a = STAGE.arena(); AR = Object.assign({}, a, { x0: a.c0 * T, x1: (a.c1 + 1) * T, floor: (a.floorCy || 2) * T, fcy: a.floorCy || 2 });   // 部屋の床の高さ（マス）は面ごと（ふつうは 2＝80）   // ボスの技の乱数も種から（デモを同じに再生する）
      if (a.boss && !(REC.beaten || []).includes(a.boss)) boss = spawnBoss();
      check = { x: spawn.x, y: spawn.y }; B = act.body(spawn.x, spawn.y, 1); camX = 0; camY = 0;
    }
    const checks = []; let items = [], cracks = [], drops = [];
    // だんのうらのドット絵（assets/runner/dannoura.webp・.json。利用者の絵）。読めるまで・読めない時は、今までのコードで描く人物
    let SPR = null, SEL = null; const ART = {};   // ART：面の背景の絵（名前 → 画像）   // SEL：ボス選択画面の絵（assets/runner/select.json）
    function loadSprite() {
      fetch('assets/runner/foes.json').then(r => r.json()).then(meta => { const img = new Image(); img.onload = () => { FSPR = { img, F: meta.frames, k: meta.scale || .5 }; }; img.src = 'assets/runner/' + meta.image; }).catch(() => {});   // 面ごとの敵の絵（利用者の絵）
      fetch('assets/runner/select.json').then(r => r.json()).then(meta => { const bg = new Image(), img = new Image(); let n = 0; const ok = () => { if (++n === 2) SEL = { bg, img, F: meta.frames, W: meta.W, H: meta.H }; }; bg.onload = ok; img.onload = ok; bg.src = 'assets/runner/' + meta.bg; img.src = 'assets/runner/' + meta.image; }).catch(() => {});   // ボス選択画面の絵（利用者の絵）
      for (const nm of ['haisui_water', 'haisui_1', 'haisui_2', 'haisui_3', 'okujo_1', 'okujo_2', 'okujo_3', 'koka_1', 'koka_2', 'koka_3', 'home']) { const img = new Image(); img.onload = () => { ART[nm] = img; }; img.src = 'assets/runner/' + nm + '.webp'; }   // 濁流・風斬・雷殻の面と、風邪菌の家の背景（利用者の絵）
      for (const id of ['kazegiri', 'dakuryu', 'raikaku', 'kazekin'])   // ボスと隠しボスのドット絵（利用者の絵）
      fetch('assets/runner/' + id + '.json').then(r => r.json()).then(meta => { const img = new Image(); img.onload = () => { BSPR[id] = { img, F: meta.frames }; }; img.src = 'assets/runner/' + meta.image; }).catch(() => {});
      fetch('assets/runner/dannoura.json').then(r => r.json()).then(meta => {
        const img = new Image(); img.onload = () => { SPR = { img, F: meta.frames }; }; img.src = 'assets/runner/' + meta.image;
      }).catch(() => {});
    }
    // 自機の動き・技・敵（minigames/runner/*.js）を順に読む（読み込み済みなら読まない）
    function loadAct() {
      const need = [['RunnerAct', 'act'], ['RunnerCombat', 'combat'], ['RunnerEnemies', 'enemies'], ['RunnerBosses', 'bosses'], ['RunnerCold', 'cold'], ['RunnerGimmicks', 'gimmicks']].filter(([g]) => typeof window[g] === 'undefined');
      const next = () => {
        if (mg._ended) return; const n = need.shift(); if (!n) { build(stageOf(selList()[0])); phase = 'intro'; phaseT = 0; return; }
        const s = document.createElement('script'); s.src = 'minigames/runner/' + n[1] + '.js'; s.async = true;
        s.onload = next; s.onerror = () => { phase = 'error'; }; document.head.appendChild(s);
      };
      next();
    }

    // ── 1 こま（1/60 秒）：技 → 自機の動き → 踏み込み → 敵 → 当たり ──
    function frame(raw) {
      if (demo) { raw = demoNext(); if (!raw) { demoEnd = { x: B.x, y: B.y, hp, kills }; endDemo(); return; } if (window.__MG_TEST__) (demo.trace = demo.trace || []).push(B.x.toFixed(2) + ',' + B.y.toFixed(2) + ',' + B.state + ',' + packIn(raw)); } else if (rec && phase === 'play' && !CZ) { recPush(packIn(raw)); if (window.__MG_TEST__) (rec.trace = rec.trace || []).push(B.x.toFixed(2) + ',' + B.y.toFixed(2) + ',' + B.state + ',' + packIn(raw)); }
      if (bossIntro > 0) { raw = {}; if (bossIntro < BOSS_INTRO_F * .45 && bossIntro > BOSS_INTRO_F * .05 && bossIntro % 4 === 0) SE.tick(); if (--bossIntro === 0 && boss) { BZ.wake(boss); banner = { t: 0, txt: 'ボス　' + bossDef().name }; } }   // ボスの登場：WARNING・名前・体力の帯が満ちる間は動けない
      const inp = Object.assign({}, raw); inp.atkP = inp.atk && !prevIn.atk; inp.jP = inp.j && !prevIn.j; inp.dP = inp.d && !prevIn.d; prevIn = raw;
      if (hitStop > 0) { hitStop--; if (inp.atkP) B.atkBuf = RunnerCombat.BUFFER_F; return; }   // 当たった瞬間の止め（押した攻撃は覚えておく）
      const wasAtk = B.atk && B.atk.id + ':' + B.atk.chain, wasSt = B.state, wasInv = B.invul;
      act.step(B, C.pre(B, inp)); C.post(B);
      if (B.atk && B.atk.id + ':' + B.atk.chain !== wasAtk) { SE.swing(B.atk.id === 'slash3'); }
      if (CZ) { coldFrame(); return; }
      for (const e of foes) E.step(e, B);
      foes = foes.filter(e => !e.gone); E.stepShots(); if (E.born.length) foes.push(...E.born.splice(0));   // ごみ袋坊が分かれた小さな袋
      // つむじ坊：ふくらんでいる間は自機を吸い寄せる（壁は越えない）
      for (const e of foes) if (e.pull && B.state !== 'hurt') { const T = map.tile, nx = B.x + e.pull, edge = nx + Math.sign(e.pull) * 8; if (!map.solid(Math.floor(edge / T), Math.floor((B.y + 10) / T))) B.x = nx; }
      // 攻撃が敵に当たる
      const hb = C.hitbox(B);
      if (hb) for (const e of foes) {
        if (e.dead || !RunnerCombat.overlap(hb, E.box(e)) || !C.tryHit(B, e)) continue;
        if (E.hurt(e, hb.dmg, hb.kb, hb.id, B.x) === 'block') { hitStop = Math.max(hitStop, 3); SE.block(); for (let i = 0; i < 6; i++) emit(e.x + (B.x - e.x) * .4, e.y + 24, Math.sign(B.x - e.x) * rnd(40, 180), rnd(-40, 160), .22, i % 2 ? '#ffffff' : '#c8d0ff', 2, 300); continue; }
        hitStop = Math.max(hitStop, hb.hitstop); shake = Math.max(shake, hb.hitstop > 5 ? .25 : .12); SE.hit(e.dead);
        const ex = e.x, ey = e.y + 18; for (let i = 0; i < (e.dead ? 16 : 8); i++) emit(ex, ey, rnd(-160, 160), rnd(-60, 200), .35, i % 2 ? '#e8f0ff' : '#00e8c8', 2.2, 400);
        if (e.dead) { kills++; dropHeal(e); }
      }
      // ひびの入った壁：溜め斬り・飛ぶ斬撃でだけ壊れる
      for (const k of cracks) { if (k.broken) continue; const T = map.tile, kb = { x0: k.c * T, x1: (k.c + 1) * T, y0: k.cy0 * T, y1: (k.cy1 + 1) * T };
        const by = (hb && (hb.id === 'charge' || hb.id === 'charge_air') && RunnerCombat.overlap(hb, kb)) || C.shots.some(sh => RunnerCombat.overlap(C.shotBox(sh), kb) && (sh.life = 0, true));
        if (by) { k.broken = true; for (let cy = k.cy0; cy <= k.cy1; cy++) map.extra.delete(k.c + ',' + cy); shake = Math.max(shake, .4); SE.hit(true); for (let i = 0; i < 30; i++) emit((k.c + .5) * T, rnd(kb.y0, kb.y1), rnd(-200, 200), rnd(0, 240), .6, i % 2 ? '#8a8aa8' : '#c8c0e0', 3, 500); banner = { t: 0, txt: '壁が崩れた' }; }
        else if (hb && RunnerCombat.overlap(hb, kb) && C.tryHit(B, k)) { SE.block(); hitStop = Math.max(hitStop, 3); } }
      // 飛ぶ斬撃（溜め 2 段）が敵に当たる
      for (const sh of C.shots) { const sb = C.shotBox(sh); for (const e of foes) { if (e.dead || !RunnerCombat.overlap(sb, E.box(e)) || !C.shotHit(sh, e)) continue; if (E.hurt(e, sb.dmg, sb.kb, 'wave', sh.x - Math.sign(sh.vx) * 60) === 'block') { SE.block(); continue; } hitStop = Math.max(hitStop, 3); SE.hit(e.dead); for (let i = 0; i < 10; i++) emit(e.x, e.y + 18, rnd(-160, 160), rnd(-60, 200), .35, i % 2 ? '#fff6a0' : '#00e8c8', 2.2, 400); if (e.dead) { kills++; dropHeal(e); } } }
      // 面の仕掛け：帯電する床・壊れる足場・帯電した看板（触れると やられ）
      if (GM) { GM.step(B, act.box(B)); if (B.invul <= 0 && B.state !== 'hurt' && GM.shock(act.box(B))) { B.atk = null; act.hurt(B, B.face || 1); for (let i = 0; i < 10; i++) emit(B.x, B.y + 20, rnd(-120, 120), rnd(20, 200), .3, i % 2 ? '#d080ff' : '#fff6a0', 2, 300); } }
      // ボスの部屋：入ると柵が閉まり、ボスが起きる
      if (boss && !boss.dead && !arenaOn && B.x > AR.x0 + 40 && B.x < AR.x1 - 20 && B.y < AR.floor + 60) { arenaOn = true; setGates(true); bossIntro = BOSS_INTRO_F; B.atk = null; B.vx = 0; SE.warn(); }
      if (boss) {
        BZ.step(boss, B); BZ.stepShots();
        for (const ev of boss.ev || []) { if (ev === 'stomp') { GM && GM.breakArena(); shake = Math.max(shake, .4); SE.land(); } if (ev === 'rushwall') { shake = Math.max(shake, .35); SE.hit(true); } if (ev === 'special') { banner = { t: 0, txt: bossDef().special || '' }; SE.warn(); shake = Math.max(shake, .3); } if (ev === 'discharge' || ev === 'counter') SE.zap(); if (ev === 'dash' || ev === 'slash') SE.swing(ev === 'dash'); if (ev === 'shot' || ev === 'grab') SE.slide(); if (ev === 'wave') { SE.warn(); banner = { t: 0, txt: '大波' }; } }
        if (GM) GM.charge(!!boss.charged && !boss.dead);
        if (hb && !boss.dead && RunnerCombat.overlap(hb, BZ.box(boss)) && C.tryHit(B, boss)) { const r = BZ.hurt(boss, hb.dmg, B.x, hb.id); if (r === 'weak') weakHit(boss); else if (r === 'block') { hitStop = Math.max(hitStop, 3); SE.block(); for (let i = 0; i < 8; i++) emit(boss.x + boss.face * 40, B.y + 30, -boss.face * rnd(40, 200), rnd(-60, 160), .25, i % 2 ? '#d080ff' : '#ffffff', 2, 200); } else if (r) { hitStop = Math.max(hitStop, hb.hitstop + 1); shake = Math.max(shake, .15); SE.hit(boss.dead); for (let i = 0; i < 10; i++) emit(boss.x, boss.y + 40, rnd(-180, 180), rnd(-40, 220), .4, i % 2 ? '#e8f0ff' : '#00e8c8', 2.4, 400); if (boss.dead) { shake = .6; SE.clear(); } } }
        if (!boss.dead) for (const sh of C.shots) { const sb = C.shotBox(sh); if (boss.dead || !RunnerCombat.overlap(sb, BZ.box(boss)) || !C.shotHit(sh, boss)) continue; const r = BZ.hurt(boss, sb.dmg, sh.x - Math.sign(sh.vx) * 40, 'wave'); if (r === 'block') { sh.life = 0; SE.block(); } else if (r) { hitStop = Math.max(hitStop, 4); SE.hit(boss.dead); for (let i = 0; i < 10; i++) emit(boss.x, boss.y + 40, rnd(-180, 180), rnd(-40, 220), .4, i % 2 ? '#fff6a0' : '#00e8c8', 2.4, 400); if (boss.dead) { shake = .6; SE.clear(); } } }
        if (boss.dead && boss.deadF === RunnerBosses.RAIKAKU.deadF) { phase = 'learn'; phaseT = 0; learnedNow = bossDef().teaches; }
        if (B.invul <= 0 && B.state !== 'hurt') { const pb = act.box(B); let hit = !boss.dead && boss.state !== 'wait' && RunnerCombat.overlap(pb, BZ.box(boss)) ? boss.x : null; for (const sh of BZ.shots) { const sb = BZ.shotBox(sh); if (sb && RunnerCombat.overlap(pb, sb)) { hit = sh.x; if (['spark', 'wave', 'blade', 'drop'].includes(sh.kind)) sh.life = 0; } } if (hit !== null) { B.atk = null; act.hurt(B, hit < B.x ? -1 : 1, true); } }
      }
      // 敵に触れる → やられ（後ろへ飛ぶ・無敵）
      if (B.invul <= 0 && B.state !== 'hurt') { const pb = act.box(B); for (const e of foes) { if (e.dead || !(RunnerCombat.overlap(pb, E.box(e)) || (E.auraBox(e) && RunnerCombat.overlap(pb, E.auraBox(e))))) continue; B.atk = null; act.hurt(B, e.x < B.x ? -1 : 1); break; } }
      // 敵の弾（瓦・風の刃・水の玉）
      if (B.invul <= 0 && B.state !== 'hurt') { const pb = act.box(B); for (const sh of E.shots) { if (!RunnerCombat.overlap(pb, E.shotBox(sh))) continue; sh.life = 0; B.atk = null; act.hurt(B, sh.x < B.x ? -1 : 1); break; } }   // 敵の方を向いたまま、後ろへ飛ぶ
      if (B.state === 'hurt' && wasSt !== 'hurt' && wasInv <= 0) damage(1, 'hit');   // やられた こま：傘の耐久 −1（風邪菌の戦いは感染ゲージなので、ここへは来ない）
      if (phase === 'play') rules();
    }
    // 遊びの決まり（穴・拾う物・途中の印・戸）：1 こまごとに見る（デモを同じに再生するため。画面の 1 回の更新に何こま進んでも同じ）
    function rules() {
      // 穴に落ちた
      if (B.y < (STAGE.fallY != null ? STAGE.fallY : -120)) { falls++; damage(1, 'pit'); if (phase === 'play') respawn(); }
      // 隠しアイテム・のど飴を拾う
      for (const it of items) if (!it.got && Math.abs(B.x - it.x) < 26 && B.y < it.y + 50 && B.y + 48 > it.y) pickItem(it);
      for (const d of drops) { if (d.got) continue; d.t += 1 / 60; if (d.vy !== 0 || d.y > E.floorAt(d.x, d.y)) { d.vy -= 900 / 60; d.y += d.vy / 60; const fy = E.floorAt(d.x, d.y + 1); if (d.y <= fy) { d.y = fy; d.vy = 0; } } if (d.t > 9 || d.y < -150) d.got = true; else if (Math.abs(B.x - d.x) < 24 && Math.abs(B.y + 20 - d.y) < 40) { d.got = true; hp = Math.min(HP_MAX, hp + 1); SE.heal(); banner = { t: 1.6, txt: 'のど飴（傘 +1）' }; } }
      drops = drops.filter(d => !d.got);
      // 途中の印
      for (const c of checks) if (!c.got && Math.abs(B.x - c.x) < 24 && Math.abs(B.y - c.y) < 60) { c.got = true; check = { x: c.x, y: c.y }; SE.check(); banner = { t: 0, txt: '途中の印（ここから やり直せる）' }; }
      // コンビニの戸
      if (Math.abs(B.x - goal.x) < 26 && Math.abs(B.y - goal.y) < 30) { phase = 'clear'; phaseT = 0; outcome = 'clear'; SE.clear(); commit(); for (let i = 0; i < 20; i++) emit(B.x, B.y + 30, rnd(-140, 140), rnd(40, 200), .8, i % 2 ? '#00e8c8' : '#e8b830', 2.5, 300); }
    }
    const bossDef = () => RunnerBosses.BOSSES.find(b => b.id === AR.boss);
    const BOSS_INTRO_F = 150; let bossIntro = 0;   // ボスの登場の間（こま）：前半 WARNING・後半 名前と体力の帯
    // ── 記録と再生 ──
    function recStart() { seed = 1 + ((Math.random() * 1e9) | 0); rec = { stage: STAGE.id, diff: DIFF, moves: [...(C ? C.learned : [])], beaten: [...(REC.beaten || [])], items: Object.assign({}, REC.items || {}), hpMax: HP_MAX, seed, data: [], cur: -1, n: 0 }; }
    function recPush(v) { if (!rec || rec.data.length >= DEMO_MAX) return; if (v === rec.cur && rec.n < 255) { rec.n++; return; } recFlush(); rec.cur = v; rec.n = 1; }
    function recFlush() { if (rec && rec.n > 0) { rec.data.push([rec.cur, rec.n]); rec.n = 0; } }
    const demoData = () => (REC.demo && REC.demo.v === 1 && REC.demo.data && REC.demo.data.length ? REC.demo : demoBuilt);
    function startDemo() {
      const d = demoData(); const st = RunnerHardStages[d.stage]; if (!st) return;
      REAL = { REC, DF, HP_MAX, hp }; REC = JSON.parse(JSON.stringify(REC)); REC.moves = d.moves.slice(); REC.beaten = d.beaten.slice(); REC.items = Object.assign({}, d.items); DF = DFT[d.diff] || DF;
      build(st); HP_MAX = d.hpMax; hp = HP_MAX; drinkUsed = false; seed = d.seed; runTime = 0; hurts = 0; falls = 0; outcome = null; acc = 0; prevIn = {};
      demo = { d, i: 0, n: 0, own: d === REC.demo || d === REAL.REC.demo }; phase = 'ready'; phaseT = 0; banner = null;
    }
    function demoNext() { const d = demo.d; while (demo.i < d.data.length && demo.n >= d.data[demo.i][1]) { demo.i++; demo.n = 0; } if (demo.i >= d.data.length) return null; demo.n++; return unpackIn(d.data[demo.i][0]); }
    function endDemo() {
      if (!demo) return; demo = null; REC = REAL.REC; DF = REAL.DF; HP_MAX = REAL.HP_MAX; hp = HP_MAX; drinkUsed = false; runTime = 0; hurts = 0; falls = 0; outcome = null; committed = false; prevIn = {};
      build(stageOf(selList()[0])); phase = 'intro'; phaseT = 0; banner = null;
    }
    // 倒した敵は 4 体に 1 体ほど「のど飴」を落とす（傘の耐久 +1。9 秒で消える）
    function dropHeal(e) { if (grng() < .25 && hp < HP_MAX + 1) drops.push({ x: e.x, y: e.y + 20, vy: 180, t: 0, got: false }); }
    // 隠しアイテム：お守り＝傘の耐久の上限 +1（今の耐久も +1）・予備のドリンク＝傘が折れそうな時に 1 度だけ直る（1 回の遊びごと）
    function pickItem(it) {
      it.got = true; REC.items = REC.items || {}; REC.items[it.id] = true; SE.item(); shake = Math.max(shake, .2);
      for (let i = 0; i < 30; i++) emit(it.x, it.y + 20, rnd(-200, 200), rnd(20, 280), .7, i % 2 ? '#ffe070' : '#ff9ad0', 2.6, 300);
      if (it.kind === 'charm') { HP_MAX = (DF ? DF.hp : 5) + charms(); hp = Math.min(HP_MAX, hp + 1); banner = { t: 0, txt: 'お守りを見つけた！　傘の耐久の上限 +1' }; }
      else banner = { t: 0, txt: '予備のドリンクを見つけた！　傘が折れそうな時に 1 度だけ直る' };
    }
    // 見つけた弱点（一度弱点で当てたボスだけ、選択画面に出す）
    const weakText = d => { const m = d && d.weak && (REC.weak || []).includes(d.id) && RunnerCombat.MOVES[d.weak]; return m ? '弱点：' + m.name : ''; };
    // 弱点で当たった：大きな止め・揺れ・光・「弱点！」。見つけた弱点は記録（選択画面に出す）
    function weakHit(e) {
      hitStop = Math.max(hitStop, 12); shake = Math.max(shake, .5); flash = Math.max(flash, .25); SE.weak(); if (mg.buzz) try { mg.buzz(60); } catch (_) {}
      for (let i = 0; i < 26; i++) emit(e.x, e.y + 50, rnd(-260, 260), rnd(-80, 300), .55, i % 3 ? '#fff6a0' : '#ff5a7a', 3, 300);
      banner = { t: 0, txt: '弱点！　' + ((RunnerCombat.MOVES[bossDef().weak] || {}).name || '') };
      REC.weak = REC.weak || []; if (!REC.weak.includes(e.id)) REC.weak.push(e.id);
      if (e.dead) { shake = .7; SE.clear(); }
    }
    // 柵（部屋の入口と出口）：map.extra に壁を足す・消す
    function setGates(on) { for (const c of [AR.c0 - 1, AR.c1 + 1]) for (let cy = AR.fcy; cy < AR.fcy + 10; cy++) { const k = c + ',' + cy; if (on) map.extra.add(k); else map.extra.delete(k); } }
    // 技を覚える：記録（gs.runnerHard.beaten・moves）に入れ、柵を開ける
    function finishLearn() {
      const d = bossDef(); REC.beaten = REC.beaten || []; REC.moves = REC.moves || [];
      if (!REC.beaten.includes(d.id)) { REC.beaten.push(d.id); firstBeat = d; }
      if (d.teaches && !REC.moves.includes(d.teaches)) REC.moves.push(d.teaches);
      if (d.teaches) C.learn(d.teaches);
      setGates(false); arenaOn = false; boss = null; phase = 'play'; phaseT = 0; banner = { t: 0, txt: 'コンビニへ（柵が開いた）' };
    }
    // ── 更新 ──
    let lastState = 'stand', chgLv = 0, rainW = 0;
    function update(dt) {
      t += dt; phaseT += dt; if (flash > 0) flash = Math.max(0, flash - dt * 2.4); if (shake > 0) shake = Math.max(0, shake - dt);
      if (banner) { banner.t += dt; if (banner.t > 2.6) banner = null; }
      for (const p of P) { if (!p.a) continue; p.l -= dt; if (p.l <= 0) { p.a = false; continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      for (let i = 0; i < RN; i++) { rx[i] -= (90 - rainW * 1.4) * dt; ry[i] += rv[i] * dt; if (ry[i] > VH + 10) { ry[i] = -10 - Math.random() * 60; rx[i] = Math.random() * (VW + 160); } if (rx[i] < -30) rx[i] += VW + 150; if (rx[i] > VW + 160) rx[i] -= VW + 150; }
      stepPetals(dt); stepWaterFx(); rainW = STAGE && STAGE.id === 'okujo' && act && !CZ ? windAt(camX + VW / 2, camY + VH / 2) : 0;   // 花びら・水のしぶき・雨の流れ（突風で斜めに）
      if (phase === 'warning' && phaseT > 2.4) startCold();
      if (phase === 'ready' && phaseT > 1.5) { phase = 'play'; phaseT = 0; if (!demo) recStart(); }   // READY：光の柱で降り立ってから動ける
      if (phase === 'intro' && !demo && phaseT > DEMO_IDLE && demoData()) startDemo();
      if (demo && (phase === 'clear' || phase === 'over') && phaseT > 1.6) endDemo();
      if (demo && phase === 'learn' && phaseT > 1.4) finishLearn();
      if (phase !== 'play' || !act) { if (phase === 'clear' && B) { B.vx = 0; } return; }
      runTime += dt;
      const inp = readInput(), wasInvul = B.invul;
      acc = Math.min(acc + dt, 5 / 60);
      while (acc >= 1 / 60 - 1e-9) { acc -= 1 / 60; frame(inp); if (phase !== 'play') break; }
      // 状態の変わり目の音と粒
      if (B.state !== lastState) {
        if (B.state === 'jump') { SE.jump(); for (let i = 0; i < 6; i++) emit(B.x, B.y, rnd(-80, 80), rnd(20, 90), .3, 'rgba(170,200,255,.75)', 2, 300); }
        if (B.state === 'dash' || B.state === 'air_dash') { SE.dash(); for (let i = 0; i < 8; i++) emit(B.x - B.face * 8, B.y + 2, -B.face * rnd(60, 160), rnd(10, 60), .3, 'rgba(170,200,255,.7)', 2, 300); }
        if (B.state === 'wall_kick') SE.kick();
        if (B.state === 'land') { SE.land(); for (let i = 0; i < 6; i++) emit(B.x + rnd(-8, 8), B.y, rnd(-70, 70), rnd(20, 70), .3, 'rgba(170,200,255,.7)', 1.8, 300); }
        if (B.state === 'slide') SE.slide();
        lastState = B.state;
      }
      { const lv = C ? C.chargeLv(B) : 0; if (lv > chgLv) SE.charge(lv); if (lv && Math.random() < .6) { const a = rnd(0, TAU), r = rnd(22, 40); emit(B.x + Math.cos(a) * r, B.y + 34 + Math.sin(a) * r, -Math.cos(a) * 70, -Math.sin(a) * 70, .3, lv > 1 ? '#ffe070' : '#7afff0', 2, 0); } chgLv = lv; }
      if (B.atk && B.atk.lv && B.atk.f === 1) SE.chargeRel(B.atk.lv);
      if (B.state === 'wall_slide' && B.vy < 0 && Math.random() < .5) emit(B.x + B.wallDir * 7, B.y + 30, -B.wallDir * rnd(10, 40), rnd(-20, 20), .25, 'rgba(200,220,255,.7)', 1.5, 200);
    }

    // ── 描画 ──
    const PAL_N = { pants: '#2e2048', shoe: '#0e0a18', jacket: '#8a74b8', jacketB: '#5e4c88', hair: '#3d2266', hairHi: '#6a44a8', skin: '#e6cdd8', hat: '#c86a9a', rim: null };
    const PAL_R = { pants: 'rgba(0,232,200,.55)', shoe: 'rgba(0,232,200,.55)', jacket: 'rgba(0,232,200,.55)', jacketB: 'rgba(0,232,200,.55)', hair: 'rgba(0,232,200,.55)', hairHi: 'rgba(0,232,200,.55)', skin: 'rgba(0,232,200,.55)', hat: 'rgba(0,232,200,.55)', rim: true };
    const J = { hx: 0, hy: 0, lean: 0, lt: [0, 0], rt: [0, 0], la: [0, 0], ra: [0, 0], ua: 0 };
    let ph = 0;
    function seg(x, y, a, l) { return [x + Math.sin(a) * l, y + Math.cos(a) * l]; }
    function limb(x, y, a1, l1, a2, l2, col, w, shoe) { const k = seg(x, y, a1, l1), f = seg(k[0], k[1], a2, l2); cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(k[0], k[1]); cx.lineTo(f[0], f[1]); cx.stroke(); if (shoe) { cx.fillStyle = shoe; cx.beginPath(); cx.ellipse(f[0] + 2, f[1] - 1, 4.5, 2.4, 0, 0, TAU); cx.fill(); } return f; }
    function setPose() {
      const st = B.state, spd = Math.abs(B.vx) * 60;
      const set = (hy, lean, lt, rt, la, ra, ua) => { J.hx = 0; J.hy = hy; J.lean = lean; J.lt[0] = lt[0]; J.lt[1] = lt[1]; J.rt[0] = rt[0]; J.rt[1] = rt[1]; J.la[0] = la[0]; J.la[1] = la[1]; J.ra[0] = ra[0]; J.ra[1] = ra[1]; J.ua = ua; };
      if (B.atk) {                                                    // 攻撃：傘を閉じて振る（腕の角度を、出る前 → 当たる間 → 戻り で動かす）
        const m = RunnerCombat.MOVES[B.atk.id], f = B.atk.f, u = f <= m.startup ? 0 : f <= m.startup + m.active ? (f - m.startup) / m.active : 1;
        const sw = { slash1: [2.8, .55], slash2: [.7, 2.5], slash3: [3.1, .25], air: [2.7, .35] }[B.atk.id] || [2.8, .55], aa = sw[0] + (sw[1] - sw[0]) * u;
        const air = m.on === 'air';
        return set(air ? -28 : -26, (B.atk.id === 'slash3' ? .35 : .22) * (u > 0 ? 1 : .4), air ? [1.1, -.2] : [.55, -.05], air ? [.3, -1.0] : [-.45, -.25], [-.6, .3], [aa, aa], 0);
      }
      if (st === 'hurt') return set(-27, -.42, [.5, .2], [-.4, -.6], [2.3, 2.9], [2.2, 2.5], -.5);
      if (st === 'slide') return set(-9, -.95, [1.55, 1.6], [1.05, -.25], [-1.1, -.6], [1.4, 1.9], 1.25);
      if (st === 'wall_slide') return set(-28, -.15, [.6, -.2], [.1, -.5], [-1.4, -.9], [2.7, 2.9], -.2);
      if (st === 'wall_kick') return set(-27, .35, [1.0, -.4], [-.6, -1.0], [1.4, 1.9], [2.75, 2.9], .3);
      if (act.STATES && (st === 'jump' || st === 'fall')) { const upk = clamp(B.vy / (5.324 * 2.5), -1, 1); return set(-28, .28, [1.2 - upk * .2, -.1], [.35, -1.1 + upk * .3], [1.1 + upk * .4, 1.8], [2.75, 2.9], .25 - upk * .15); }
      if (st === 'dash') { const s = Math.sin(ph); return set(-25, .55, [1.1 * s + .3, -.6], [-.9 * s + .2, -1.2], [-1.2, -.4], [2.6, 2.8], .55); }
      if (spd < 10) { const b = Math.sin(t * 2.4) * .6; return set(-28 + b, .06, [.12, .04], [-.1, -.12], [.15, .5], [2.85, 3.0], .08); }
      const s = Math.sin(ph), c = Math.cos(ph);
      J.hx = 0; J.hy = -27 - Math.abs(c) * 2.4; J.lean = .2; J.lt[0] = .85 * s; J.lt[1] = J.lt[0] - (.15 + 1.25 * Math.max(0, c)); J.rt[0] = -.85 * s; J.rt[1] = J.rt[0] - (.15 + 1.25 * Math.max(0, -c)); J.la[0] = -.95 * s + .2; J.la[1] = J.la[0] + 1.3; J.ra[0] = 2.7 + s * .08; J.ra[1] = 2.95 + s * .06; J.ua = .32;
    }
    function drawFigure(pal, ox, oy) {
      cx.save(); cx.translate(ox, oy); cx.lineCap = 'round'; cx.lineJoin = 'round';
      const hx = J.hx, hy = J.hy, sx = hx + Math.sin(J.lean) * 17, sy = hy - Math.cos(J.lean) * 17, hdx = sx + Math.sin(J.lean) * 8.5, hdy = sy - Math.cos(J.lean) * 8.5;
      const wave = Math.sin(t * 9) * 2.5, back = Math.abs(B.vx) > .5 ? 1 : .4;
      cx.fillStyle = pal.hair; cx.beginPath(); cx.moveTo(hdx - 3, hdy - 6); cx.quadraticCurveTo(hdx - 16 * back - 6, hdy - 6 + wave, hdx - 24 * back - 4, hdy + 4 + wave * 1.5); cx.quadraticCurveTo(hdx - 12 * back - 4, hdy + 4, hdx - 4, hdy + 3); cx.closePath(); cx.fill();
      limb(hx - 1, hy, J.rt[0], 14, J.rt[1], 14, pal.rim ? pal.pants : '#221838', 6, pal.shoe);
      const hand = limb(sx - 1, sy + 1, J.ra[0], 10, J.ra[1], 10, pal.rim ? pal.jacket : pal.jacketB, 5, null);
      cx.strokeStyle = pal.jacket; cx.lineWidth = 11; cx.beginPath(); cx.moveTo(hx, hy); cx.lineTo(sx, sy); cx.stroke();
      if (!pal.rim) { cx.strokeStyle = '#e8a8c8'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(hx + Math.cos(J.lean) * 1.5, hy - 2); cx.lineTo(sx + Math.cos(J.lean) * 1.5, sy + 3); cx.stroke(); }
      limb(hx + 1, hy, J.lt[0], 14, J.lt[1], 14, pal.pants, 6, pal.shoe);
      cx.fillStyle = pal.skin; cx.beginPath(); cx.arc(hdx + 1, hdy, 7, 0, TAU); cx.fill();
      cx.fillStyle = pal.hair; cx.beginPath(); cx.arc(hdx - 1, hdy - 1, 7.6, Math.PI * .55, Math.PI * 1.95); cx.quadraticCurveTo(hdx + 6, hdy - 2, hdx + 3, hdy + 1); cx.closePath(); cx.fill(); cx.fillRect(hdx - 7, hdy - 2, 4, 11);
      if (!pal.rim) { cx.fillStyle = pal.hairHi; cx.fillRect(hdx - 4, hdy - 7, 5, 1.5); cx.strokeStyle = '#2a1c36'; cx.lineWidth = 1; cx.strokeRect(hdx + 3.5, hdy - .6, 4.4, 3); cx.fillStyle = 'rgba(200,255,250,.85)'; cx.fillRect(hdx + 4, hdy, 3.5, 2); cx.fillStyle = '#ff9ac8'; for (let i = 0; i < 5; i++) { const a = i * TAU / 5; cx.beginPath(); cx.arc(hdx - 5 + Math.cos(a) * 1.3, hdy - 6 + Math.sin(a) * 1.3, 1.1, 0, TAU); cx.fill(); } }
      cx.save(); cx.translate(hdx + 1, hdy - 7); cx.rotate(J.lean * .6 - .12); cx.fillStyle = pal.hat; cx.fillRect(-6, -1, 12, 2); cx.fillRect(-3.5, -7, 7, 6.5); cx.restore();
      limb(sx + 1, sy + 1, J.la[0], 10, J.la[1], 10, pal.jacket, 5, null);
      if (B.atk) drawClosedUmbrella(pal, hand[0], hand[1]); else drawUmbrella(pal, hand[0], hand[1], J.ua);
      cx.restore();
    }
    // 攻撃の形（仮）：傘を閉じて刀のように振る。腕の向き（J.ra）に合わせて、閉じた傘を手の先へ伸ばす
    function drawClosedUmbrella(pal, hx, hy) {
      const a = J.ra[1];
      cx.save(); cx.translate(hx, hy); cx.rotate(-a + Math.PI);
      cx.strokeStyle = pal.rim ? pal.jacket : '#c8c0d8'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(0, 3); cx.lineTo(0, -40); cx.stroke();
      if (!pal.rim) { cx.fillStyle = 'rgba(200,215,240,.85)'; cx.beginPath(); cx.moveTo(-3.5, -8); cx.lineTo(0, -40); cx.lineTo(3.5, -8); cx.closePath(); cx.fill(); cx.strokeStyle = '#8a74b8'; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(-3, -16); cx.lineTo(3, -18); cx.stroke(); }
      cx.restore();
    }
    function drawUmbrella(pal, hx, hy, ua) {
      cx.save(); cx.translate(hx, hy); cx.rotate(ua);
      const R = 23, top = -40;
      cx.strokeStyle = pal.rim ? pal.jacket : '#c8c0d8'; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(0, top - 4); cx.stroke(); cx.beginPath(); cx.arc(2.5, 0, 2.5, Math.PI, 0, true); cx.stroke();
      if (pal.rim) { cx.restore(); return; }
      const dmg = clamp(Math.ceil((HP_MAX - hp) * 3 / HP_MAX), 0, 3), lf = dmg >= 2 ? -10 : 0, flap = dmg >= 1 ? Math.sin(t * 22) * 3 : 0;
      cx.fillStyle = 'rgba(220,235,255,.24)'; cx.strokeStyle = 'rgba(235,245,255,.8)'; cx.lineWidth = 1.1; cx.beginPath();
      cx.moveTo(-R, top + 16 + lf); cx.quadraticCurveTo(-R * .85, top - 2, 0, top - 4); cx.quadraticCurveTo(R * .85, top - 2, R, top + 16); cx.quadraticCurveTo(R * .75, top + 12, R * .5, top + 14 + flap); cx.quadraticCurveTo(R * .25, top + 11, 0, top + 14); cx.quadraticCurveTo(-R * .25, top + 11, -R * .5, top + 14 + lf * .6); cx.quadraticCurveTo(-R * .75, top + 12 + lf, -R, top + 16 + lf); cx.closePath(); cx.fill(); cx.stroke();
      cx.strokeStyle = 'rgba(235,245,255,.45)'; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(0, top - 4); cx.quadraticCurveTo(-R * .3, top + 2, -R * .5, top + 14 + lf * .6); cx.moveTo(0, top - 4); cx.quadraticCurveTo(R * .3, top + 2, R * .5, top + 14 + flap); cx.stroke();
      cx.restore();
    }
    // 画面の座標：x = 世界の x − camX、y = 地面の基準から（上が＋）→ 画面の下が 0
    const sx = x => x - camX, sy = y => VH - (y - camY);
    function drawBack() {
      if (CZ && CZ.home && ART.home) {   // 家の絵：世界の y ＝ 620 − 絵の y（1 階の縁側の前の縁が 80・2 階の床が 342）
        cx.fillStyle = '#251855'; cx.fillRect(0, 0, VW, VH); const sm = cx.imageSmoothingEnabled; cx.imageSmoothingEnabled = false;
        cx.drawImage(ART.home, Math.floor(sx(0)), Math.floor(sy(620)), 2001, 668); cx.imageSmoothingEnabled = sm; return;
      }
      if (CZ) { drawHome(); return; }
      if (STAGE.art && STAGE.art.every(n => ART[n])) { drawArt(); drawAmbient(); return; }
      if (STAGE.id === 'koka') { drawKoka(); return; }
      if (STAGE.id === 'okujo') { drawOkujo(); return; }
      if (STAGE.id === 'haisui') { drawHaisui(); return; }
      const g = cx.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, '#0a0820'); g.addColorStop(.6, '#1a1238'); g.addColorStop(1, '#241a40'); cx.fillStyle = g; cx.fillRect(0, 0, VW, VH);
      // 遠くの家並み（2 枚・ゆっくり流れる）
      for (const [k, col, hBase, wd] of [[.2, '#140f2c', 200, 90], [.45, '#1c1538', 140, 70]]) {
        cx.fillStyle = col; const off = (camX * k) % (wd * 8);
        for (let i = -1; i < VW / wd + 2; i++) { const n = Math.floor((camX * k) / wd) + i, hh = hBase + ((n * 73) % 5) * 26 - camY * k * .3, x = i * wd - (camX * k) % wd; cx.fillRect(x, VH - hh - 60, wd - 6, hh + 60); if (k > .3) { cx.fillStyle = 'rgba(255,214,120,.5)'; for (let w = 0; w < 3; w++) if ((n * 7 + w * 3) % 4 === 0) cx.fillRect(x + 10 + w * 18, VH - hh - 40 + w * 22, 8, 10); cx.fillStyle = col; } }
        void off;
      }
    }
    function drawTiles() {
      const T = map.tile, c0 = Math.floor(camX / T) - 1, c1 = c0 + Math.ceil(VW / T) + 3, artOn = artVisible();
      for (let c = c0; c <= c1; c++) for (let cy = 0; cy < ROWS.length; cy++) {
        const ch = map.at(c, cy), x = sx(c * T), y = sy((cy + 1) * T);
        if (artOn) continue;                                         // 背景の絵が足場を描いている
        if (CZ && CZ.home && ART.home) continue;                    // 家の絵が床を描いている
        if (ch === '#' && CZ) {   // 家の床（板の間）と壁
          const wall = cy > 1; cx.fillStyle = wall ? '#3a2a24' : '#6a4a32'; cx.fillRect(x, y, T + .5, T + .5);
          if (!wall) { cx.fillStyle = 'rgba(0,0,0,.22)'; cx.fillRect(x, y + T / 2, T, 1); cx.fillRect(x + (c % 3) * 13, y, 1, T); if (map.at(c, cy + 1) !== '#') { cx.fillStyle = '#8a6a48'; cx.fillRect(x, y, T + .5, 4); } }
          else { cx.fillStyle = 'rgba(255,255,255,.05)'; cx.fillRect(x + 4, y, 3, T); }
        } else if (ch === '#' && STAGE.id === 'okujo') {   // ビル：壁に窓・屋上の縁に手すり
          const topOpen = map.at(c, cy + 1) !== '#';
          cx.fillStyle = '#241c3a'; cx.fillRect(x, y, T + .5, T + .5); cx.fillStyle = (c * 7 + cy * 3) % 5 < 2 ? 'rgba(255,200,120,.35)' : 'rgba(120,110,180,.25)'; cx.fillRect(x + 10, y + 10, 20, 16);
          if (topOpen) { cx.fillStyle = '#4a3e66'; cx.fillRect(x, y, T + .5, 6); cx.strokeStyle = 'rgba(200,190,230,.5)'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(x, y - 14); cx.lineTo(x + T, y - 14); for (let i = 0; i <= T; i += 10) { cx.moveTo(x + i, y - 14); cx.lineTo(x + i, y); } cx.stroke(); }
        } else if (ch === '#' && STAGE.id === 'haisui') {   // 濡れたコンクリートの護岸
          const topOpen = map.at(c, cy + 1) !== '#';
          cx.fillStyle = '#20263a'; cx.fillRect(x, y, T + .5, T + .5); cx.fillStyle = '#2a3048'; cx.fillRect(x + 2, y + 2, T - 4, T - 4); cx.fillStyle = 'rgba(120,180,255,.12)'; cx.fillRect(x + 4, y + 20, T - 8, 2);
          if (topOpen) { cx.fillStyle = '#3e4a6a'; cx.fillRect(x, y, T + .5, 5); cx.fillStyle = 'rgba(160,200,255,.4)'; cx.fillRect(x, y + 5, T, 1); }
        } else if (ch === '=' && STAGE.id === 'haisui') {   // 鉄の足場（手すり付き）
          cx.fillStyle = '#5a6078'; cx.fillRect(x, y, T + .5, 6); cx.fillStyle = '#3a3e52'; for (let i = 4; i < T; i += 8) cx.fillRect(x + i, y + 6, 3, 10); cx.strokeStyle = 'rgba(220,230,255,.4)'; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(x, y - 12); cx.lineTo(x + T, y - 12); cx.stroke();
        } else if (ch === '^' && STAGE.id === 'haisui') {   // 濁った排水（とげの代わりの見た目）
          cx.fillStyle = 'rgba(70,60,120,.9)'; cx.fillRect(x, y + 8, T + .5, T - 8); cx.strokeStyle = 'rgba(190,200,255,.7)'; cx.lineWidth = 2; cx.beginPath(); for (let i = 0; i <= T; i += 8) cx.lineTo(x + i, y + 8 + Math.sin((c * T + i) * .2 + t * 8) * 3); cx.stroke();
        } else if (ch === '#' && STAGE.id === 'koka') {   // 打ちっぱなしのコンクリート・縁に黄と黒の注意の帯
          const topOpen = map.at(c, cy + 1) !== '#';
          cx.fillStyle = '#2c2a3c'; cx.fillRect(x, y, T + .5, T + .5); cx.fillStyle = '#353348'; cx.fillRect(x + 2, y + 2, T - 4, T - 4);
          cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(x + 6, y + 8, 2, 2); cx.fillRect(x + 28, y + 26, 2, 2); cx.fillRect(x, y + T - 1, T, 1);
          if (topOpen) { for (let i = 0; i < 4; i++) { cx.fillStyle = i % 2 ? '#1a1a22' : '#e8b830'; cx.fillRect(x + i * 10, y, 10, 5); } cx.fillStyle = 'rgba(200,160,255,.3)'; cx.fillRect(x, y + 5, T, 1); }
        } else if (ch === '#') {
          const topOpen = map.at(c, cy + 1) !== '#';
          cx.fillStyle = '#2a2440'; cx.fillRect(x, y, T + .5, T + .5);
          cx.fillStyle = '#332b4e'; cx.fillRect(x + 2, y + 2, T - 4, T - 4);
          cx.fillStyle = 'rgba(0,0,0,.25)'; cx.fillRect(x, y + T / 2, T, 1); cx.fillRect(x + (cy % 2 ? T / 2 : 0), y, 1, T / 2); cx.fillRect(x + (cy % 2 ? 0 : T / 2), y + T / 2, 1, T / 2);
          if (topOpen) { cx.fillStyle = '#5a4e80'; cx.fillRect(x, y, T + .5, 4); cx.fillStyle = 'rgba(160,190,255,.35)'; cx.fillRect(x, y + 4, T, 1); }
        } else if (ch === '=') {
          cx.fillStyle = '#7a2a58'; cx.fillRect(x, y, T + .5, 7); for (let i = 0; i < 4; i++) { cx.fillStyle = i % 2 ? '#e8e0f0' : '#c86a9a'; cx.fillRect(x + i * 10, y + 7, 10, 5); }
        } else if (ch === '^') {
          cx.fillStyle = '#5a4030'; cx.fillRect(x, y + T - 10, T, 10);
          cx.fillStyle = '#c8b8a8'; for (let i = 0; i < 4; i++) { cx.beginPath(); cx.moveTo(x + i * 10, y + T - 8); cx.lineTo(x + i * 10 + 5, y + T - 26 - (i % 2) * 6); cx.lineTo(x + i * 10 + 10, y + T - 8); cx.closePath(); cx.fill(); }
        }
      }
      if (CZ) return;
      if (arenaOn && AR) for (const c of [AR.c0 - 1, AR.c1 + 1]) {   // ボスの部屋の柵（閉まっている間）：縦の鉄格子
        const x = sx(c * T), y0 = sy((AR.fcy + 10) * T), y1 = sy(AR.fcy * T); cx.fillStyle = 'rgba(20,14,40,.78)'; cx.fillRect(x, y0, T, y1 - y0);
        cx.fillStyle = '#7a6aa8'; for (let i = 4; i < T; i += 9) cx.fillRect(x + i, y0, 3, y1 - y0); cx.fillStyle = '#e8b830'; for (let yy = y0; yy < y1; yy += 60) cx.fillRect(x, yy, T, 5);
        cx.fillStyle = `rgba(255,90,140,${.35 + .25 * Math.sin(t * 6)})`; cx.fillRect(x, y1 - 6, T, 6);
      }
      drawGimmicks();
      // 途中の印（傘立て）とコンビニ
      for (const c of checks) { const x = sx(c.x), y = sy(c.y); cx.fillStyle = c.got ? '#00e8c8' : '#5a5a78'; cx.fillRect(x - 3, y - 34, 6, 34); cx.fillRect(x - 10, y - 38, 20, 5); }
      const gx = sx(goal.x), gy = sy(goal.y);
      cx.fillStyle = '#e8f0ff'; cx.fillRect(gx - 70, gy - 120, 140, 120); cx.fillStyle = '#30a8ff'; cx.fillRect(gx - 70, gy - 120, 140, 18); cx.fillStyle = '#ff7a30'; cx.fillRect(gx - 70, gy - 102, 140, 6);
      cx.fillStyle = '#fff'; cx.font = 'bold 13px sans-serif'; cx.textAlign = 'center'; cx.fillText('24H', gx, gy - 106);
      cx.fillStyle = 'rgba(255,250,200,.85)'; cx.fillRect(gx - 22, gy - 70, 44, 70); cx.fillStyle = 'rgba(255,240,160,.25)'; cx.fillRect(gx - 90, gy - 4, 180, 6);
    }
    // 高架下・都市送電区：夜の街・高架（上を電車が通る）・鉄塔と電線・遠くの雷
    function drawKoka() {
      const g = cx.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, '#120a28'); g.addColorStop(.55, '#22163e'); g.addColorStop(1, '#2a1c44'); cx.fillStyle = g; cx.fillRect(0, 0, VW, VH);
      if ((t * 1.3) % 6 < .12) { cx.fillStyle = 'rgba(200,170,255,.18)'; cx.fillRect(0, 0, VW, VH); }   // 遠くの稲光
      // ビル（2 枚）
      for (const [k, col, hBase, wd] of [[.15, '#180f30', 260, 80], [.35, '#201640', 180, 64]]) {
        for (let i = -1; i < VW / wd + 2; i++) { const n = Math.floor((camX * k) / wd) + i, hh = hBase + ((n * 61) % 6) * 30 - camY * k * .3, x = i * wd - (camX * k) % wd; cx.fillStyle = col; cx.fillRect(x, VH - hh - 60, wd - 8, hh + 60);
          cx.fillStyle = k > .3 ? 'rgba(255,120,220,.45)' : 'rgba(170,140,255,.35)'; for (let w = 0; w < 6; w++) if ((n * 5 + w * 7) % 5 < 2) cx.fillRect(x + 8 + (w % 3) * 18, VH - hh - 40 + Math.floor(w / 3) * 26, 8, 10); }
      }
      // 鉄塔と電線
      const k2 = .55, sp = 520; for (let i = -1; i < VW / sp + 2; i++) { const x = i * sp - (camX * k2) % sp + 200, base = VH - 40 + camY * .2;
        cx.strokeStyle = '#3a2c5a'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(x - 40, base); cx.lineTo(x - 6, base - 320); cx.lineTo(x + 6, base - 320); cx.lineTo(x + 40, base); cx.stroke();
        cx.lineWidth = 1.5; for (let h = 40; h < 320; h += 40) { const w = 40 - h * 34 / 320; cx.beginPath(); cx.moveTo(x - w, base - h); cx.lineTo(x + w - 4, base - h - 40); cx.moveTo(x + w, base - h); cx.lineTo(x - w + 4, base - h - 40); cx.stroke(); }
        cx.strokeStyle = 'rgba(160,140,200,.5)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x - 60, base - 300); cx.lineTo(x + 60, base - 300); cx.stroke();
        cx.beginPath(); for (const dy of [0, 22]) { cx.moveTo(x + 60, base - 300 + dy); cx.quadraticCurveTo(x + sp / 2, base - 240 + dy, x + sp - 60, base - 300 + dy); } cx.stroke(); }
      // 高架（上の方を横切る桁と柱）
      const k3 = .8, gy = 40 + camY * .1; cx.fillStyle = '#16102a'; cx.fillRect(0, gy, VW, 46); cx.fillStyle = '#e8b830'; for (let x = -((camX * k3) % 40); x < VW; x += 40) cx.fillRect(x, gy + 40, 20, 6);
      cx.fillStyle = 'rgba(255,160,230,.5)'; const tr = ((t * 260) % (VW + 600)) - 300; if (Math.floor(t / 9) % 2 === 0) for (let w = 0; w < 10; w++) cx.fillRect(tr + w * 28, gy + 12, 18, 8);   // 電車の窓
      for (let i = -1; i < VW / 360 + 2; i++) { const x = i * 360 - (camX * k3) % 360; cx.fillStyle = '#1c1434'; cx.fillRect(x, gy + 46, 34, VH); cx.fillStyle = 'rgba(255,255,255,.04)'; cx.fillRect(x + 4, gy + 46, 4, VH); }
    }
    // 背景の絵を面に並べる（1 枚＝2000×667 の世界の px。保存は半分なので 2 倍で描く・ぼかさない）。絵の上は夜空の色
    const artVisible = () => STAGE.art && STAGE.art.every(n => ART[n]);
    // ── 背景の絵の上で動く物（絵は 1 枚の止まった絵なので、動くべき所をコードで重ねる）。座標は世界の px（絵の x ＋ 絵の番号×2000・y＝artTop − 絵の y） ──
    const AMB = {
      okujo: { trees: [[220, 470, 150], [5690, 365, 110]], ribbons: true },   // 桜（中心 x・y・広さ）・空を流れる風の帯
      haisui: { trees: [[90, 555, 90]], falls: [[425, 505, 275, 140], [595, 680, 275, 140], [745, 830, 275, 140], [2503, 2533, 505, 60], [3013, 3043, 505, 60], [4600, 4620, 305, 235], [5657, 5680, 305, 225]] },   // 滝：x0・x1・上・下
      koka: { trees: [[55, 548, 100]], sky: [[880, 1180], [1640, 1820], [2550, 2820], [3640, 3860]], glow: [[1230, 368], [1290, 368], [1760, 368], [1830, 368], [2470, 458], [2540, 458], [2610, 448], [3290, 638], [3420, 638], [3240, 528], [3420, 528], [4830, 458], [5170, 498], [5540, 458]], deco: [[460, 560, 108], [740, 870, 113], [2680, 2760, 58], [2920, 3000, 58]], coils: [[4830, 470, 5170, 560], [5170, 560, 5540, 470]] },
    };
    // 桜の花びら：木から散り、風（いつもの そよ風＋突風）に乗って流れる。ひらひら回る
    const PET = []; for (let i = 0; i < 90; i++) PET.push({ a: false, x: 0, y: 0, vx: 0, vy: 0, ph: 0, r: 0, l: 0 });
    function windAt(x, y) {   // その場所の風（px/秒）：いつもの そよ風 ＋ 吹いている突風
      let w = STAGE.id === 'okujo' ? 34 : 18; if (GM) for (const g of GM.winds) { const T = map.tile; if (x > g.c0 * T - 200 && x < (g.c1 + 1) * T + 200) { if (GM.live(g)) w += g.dir * g.force * 95; else if (GM.warn(g)) w += g.dir * 30; } } return w;
    }
    function stepPetals(dt) {
      const A = AMB[STAGE && STAGE.id]; if (!A || CZ || !act) { for (const p of PET) p.a = false; return; }
      for (const tr of A.trees || []) { if (Math.abs(sx(tr[0])) > VW * 1.6) continue; if (Math.random() < dt * (STAGE.id === 'okujo' ? 7 : 4)) { const p = PET.find(q => !q.a); if (p) { const a = rnd(0, TAU), r = rnd(0, tr[2]); Object.assign(p, { a: true, x: tr[0] + Math.cos(a) * r, y: tr[1] + Math.sin(a) * r * .55, vx: 0, vy: -rnd(18, 34), ph: rnd(0, TAU), r: rnd(0, TAU), l: rnd(7, 12), s: rnd(2.2, 3.6) }); } } }
      if (STAGE.id === 'okujo' && Math.random() < dt * 3) { const p = PET.find(q => !q.a); if (p) { const w = windAt(camX + VW / 2, 0); Object.assign(p, { a: true, x: camX + (w > 0 ? -20 : VW + 20) + (Math.random() < .5 ? rnd(0, VW) : 0), y: camY + VH + 20, vx: 0, vy: -rnd(15, 28), ph: rnd(0, TAU), r: rnd(0, TAU), l: rnd(8, 12), s: rnd(2, 3.2) }); } }   // 空から舞う
      for (const p of PET) { if (!p.a) continue; p.l -= dt; const w = windAt(p.x, p.y); p.vx += (w - p.vx) * Math.min(1, dt * 1.6); p.ph += dt * 4; p.r += dt * (3 + Math.abs(p.vx) * .03);
        p.x += (p.vx + Math.sin(p.ph) * 16) * dt; p.y += (p.vy + Math.cos(p.ph * .7) * 10) * dt; if (p.l <= 0 || p.y < camY - 60 || sx(p.x) < -300 || sx(p.x) > VW + 300) p.a = false; }
    }
    function drawPetals() {
      for (const p of PET) { if (!p.a) continue; const x = sx(p.x), y = sy(p.y); if (x < -10 || x > VW + 10 || y < -10 || y > VH + 10) continue;
        cx.save(); cx.translate(x, y); cx.rotate(p.r); cx.scale(1, Math.abs(Math.sin(p.ph)) * .8 + .2); cx.globalAlpha = Math.min(1, p.l); cx.fillStyle = (p.ph | 0) % 3 ? '#ffb8dc' : '#ff8ac8';
        cx.beginPath(); cx.ellipse(0, 0, p.s, p.s * .62, 0, 0, TAU); cx.fill(); cx.restore(); }
      cx.globalAlpha = 1;
    }
    // 風の帯：半透明の白い帯が うねりながら流れる（屋上の空・突風の中）
    function ribbon(x, y, len, amp, ph, a, wdt) {
      const g = cx.createLinearGradient(x - len / 2, 0, x + len / 2, 0); g.addColorStop(0, 'rgba(235,225,255,0)'); g.addColorStop(.5, `rgba(235,225,255,${a})`); g.addColorStop(1, 'rgba(235,225,255,0)');
      cx.strokeStyle = g; cx.lineWidth = wdt; cx.lineCap = 'round'; cx.beginPath();
      for (let i = 0; i <= 16; i++) { const k = i / 16, xx = x - len / 2 + len * k, yy = y + Math.sin(ph + k * 5) * amp; i ? cx.lineTo(xx, yy) : cx.moveTo(xx, yy); } cx.stroke(); cx.lineCap = 'butt';
    }
    function drawAmbient() {
      const A = AMB[STAGE.id]; if (!A) return;
      if (A.ribbons) for (let i = 0; i < 4; i++) { const sp = 30 + i * 9, x = ((i * 523 + t * sp - camX * .25) % (VW + 600) + VW + 600) % (VW + 600) - 300, y = 60 + i * 52 - camY * .1; ribbon(x, y, 260 + i * 40, 7, t * .8 + i, .16, 3); }   // 空のゆるい風
      // 滝：落ちる水の筋・白いしぶき（下で跳ねる）
      for (const [x0, x1, y0, y1] of A.falls || []) { const X0 = sx(x0), X1 = sx(x1); if (X1 < -20 || X0 > VW + 20) continue; const Y0 = sy(y0), Y1 = sy(y1), w = X1 - X0;
        cx.save(); cx.beginPath(); cx.rect(X0, Y0, w, Y1 - Y0 + 4); cx.clip(); cx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < Math.max(3, w / 4); i++) { const xx = X0 + ((i * 37) % Math.max(1, w)) + Math.sin(t * 3 + i) * 1.5, len = 18 + (i * 13) % 30, yy = Y0 + ((t * (260 + (i * 31) % 90) + i * 57) % (Y1 - Y0 + len)) - len; cx.strokeStyle = i % 3 ? 'rgba(170,210,255,.5)' : 'rgba(240,250,255,.75)'; cx.lineWidth = i % 4 ? 1.5 : 2.5; cx.beginPath(); cx.moveTo(xx, yy); cx.lineTo(xx, yy + len); cx.stroke(); }
        cx.restore();
        if (Math.random() < .5) emit(rnd(x0, x1), y1 + 4, rnd(-50, 50), rnd(40, 140), .35, Math.random() < .5 ? 'rgba(235,245,255,.85)' : 'rgba(150,200,255,.75)', 2, 380); }   // 落ちた所のしぶき
      // 空の稲光：時々、決まった空の所が光って、稲妻が走る
      if (A.sky) { const n = Math.floor(t / 2.7), ph = t % 2.7; if (ph < .28) { const [a, b] = A.sky[n % A.sky.length], x = sx(a + ((n * 97) % Math.max(1, b - a))); if (x > -200 && x < VW + 200) {
        const top = sy(STAGE.artTop || 698), al = ph < .06 ? .9 : ph < .12 ? .3 : ph < .18 ? .75 : .25; cx.globalCompositeOperation = 'lighter'; cx.fillStyle = `rgba(190,150,255,${al * .22})`; cx.fillRect(x - 220, top, 440, 210);
        cx.strokeStyle = `rgba(235,220,255,${al})`; cx.lineWidth = 2.5; cx.beginPath(); let px = x, py = top; cx.moveTo(px, py); let sd = n * 7; for (let k = 0; k < 9; k++) { sd = (sd * 31 + 17) % 97; px += (sd % 30) - 15; py += 22; cx.lineTo(px, py); } cx.stroke(); cx.lineWidth = 1; cx.stroke(); cx.globalCompositeOperation = 'source-over'; } } }
      // 碍子・コイルの光（脈打つ）
      if (A.glow) { cx.globalCompositeOperation = 'lighter'; A.glow.forEach(([gx, gy], i) => { const x = sx(gx), y = sy(gy); if (x < -60 || x > VW + 60) return; const k = .5 + .5 * Math.sin(t * 2.2 + i * 1.7), r = 26 + k * 10; const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,170,255,${.32 * k + .1})`); g.addColorStop(1, 'rgba(255,120,240,0)'); cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2); }); cx.globalCompositeOperation = 'source-over'; }
      // コイルの間を走る放電（時々）
      if (A.coils) A.coils.forEach(([ax, ay, bx, by], i) => { if ((t * 1.1 + i * .9) % 3.2 > .35) return; const X0 = sx(ax), X1 = sx(bx); if (Math.max(X0, X1) < -40 || Math.min(X0, X1) > VW + 40) return; zap(X0, sy(ay), X1, sy(by), 'rgba(255,200,255,.9)', 6); });
      // 絵の床の光る所（飾り）：ぱちぱち
      if (A.deco) for (const [x0, x1, y] of A.deco) { const X0 = sx(x0), X1 = sx(x1); if (X1 < 0 || X0 > VW) continue; if (Math.random() < .35) zap(X0 + rnd(0, X1 - X0), sy(y) - 2, X0 + rnd(0, X1 - X0), sy(y) - rnd(4, 14), 'rgba(255,170,255,.8)', 3); }
    }
    // ── 濁流の面の水：絵の水（ふだんの水面）と増水を、1 枚の続いた水面で描く ──
    //   水面の高さは x ごとに決まる（haisuiSurface）。増水した所は なめらかに盛り上がり、端は ゆるやかに下がる（四角く切れない）
    //   絵から切り出した波の帯（haisui_water）を、細い縦の短冊に分けて それぞれ上下にうねらせ、奥と手前の 2 枚を逆向きに流す。帯より深い所は深い水の色
    const HAISUI_BASE = [105, 18, 18];                                 // 絵ごとの ふだんの水面（世界の y。絵の波の位置に合わせる）
    const haisuiWaterOn = () => STAGE && STAGE.id === 'haisui' && !!ART.haisui_water && !CZ && artVisible();
    const smooth = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
    function haisuiSurface(wx) {
      const T = map.tile, i = Math.max(0, Math.min(2, Math.floor(wx / 2000))), f = wx - i * 2000;   // 絵の境目の前後 220px で ふだんの水面を なめらかにつなぐ
      let s0 = HAISUI_BASE[i]; if (f > 1780 && i < 2) s0 += (HAISUI_BASE[i + 1] - s0) * smooth((f - 1780) / 440); else if (f < 220 && i > 0) s0 = HAISUI_BASE[i - 1] + (s0 - HAISUI_BASE[i - 1]) * smooth((f + 220) / 440);
      if (GM) for (const fl of GM.floods) { const lv = GM.level(fl); if (lv <= 1) continue; const a = fl.c0 * T, b = (fl.c1 + 1) * T; if (wx < a - 20 || wx > b + 20) continue;
        const edge = smooth(Math.min((wx - (a - 20)) / 56, ((b + 20) - wx) / 56)), grow = smooth(lv / 26); s0 = Math.max(s0, s0 + (fl.base + lv - s0) * edge * grow); }
      return s0;
    }
    function drawWaterBody(surf, bottom, rough) {
      const WT = ART.haisui_water; if (!WT) return; const tw = WT.width, th = WT.height, st = 8, half = st / 2;
      const wave = wx => (Math.sin(wx * .017 + t * 2.1) * 4 + Math.sin(wx * .0063 - t * 1.25) * 3.5 + Math.sin(wx * .045 + t * 3.7) * 1.2) * (rough || 1);
      const cols = []; for (let x = Math.floor(-camX % st) - st; x < VW + st; x += st) { const wx = x + camX, s0 = surf(wx); if (s0 == null) continue; cols.push([x, wx, sy(s0) - wave(wx)]); }
      if (!cols.length) return;
      const sm = cx.imageSmoothingEnabled; cx.imageSmoothingEnabled = false;
      const tex = (x, wx, ty, k, sp, a) => { let u = ((wx * .5 * k + t * sp) % tw + tw) % tw; if (u + half > tw) u = tw - half; cx.globalAlpha = a; cx.drawImage(WT, u, 0, half, th, x, ty, st + .5, th * 2); };
      for (const [x, wx, ty] of cols) tex(x, wx, ty - 34 + Math.sin(wx * .011 + t * 1.6) * 3, .9, 9, .55);    // 奥の波（暗く・ゆっくり・逆向き）
      cx.globalAlpha = 1; cx.fillStyle = '#0b196b'; cx.beginPath(); for (const [x, wx, ty] of cols) { const y0 = ty - 22 + th * 2 - 3; if (y0 < bottom) cx.rect(x, y0, st + .5, bottom - y0); } cx.fill();   // 深い所
      for (const [x, wx, ty] of cols) tex(x, wx, ty - 22, 1, -13, 1);                                          // 手前の波
      cx.globalAlpha = 1; cx.imageSmoothingEnabled = sm;
      cx.globalCompositeOperation = 'lighter'; cx.fillStyle = 'rgba(235,245,255,.8)';   // 波頭のきらめき
      for (let i = 0; i < cols.length; i += 3) { const [x, wx, ty] = cols[i]; if (Math.sin(wx * .31 + t * 5) > .82) cx.fillRect(x + 2, ty - 18 + Math.sin(t * 7 + i) * 2, 2, 2); }
      cx.globalCompositeOperation = 'source-over';
    }
    // 水のしぶき：増水が上がる間は水面から しぶきと泡が上がり、端（柱・岸壁）で砕ける
    const prevLv = new Map();
    function stepWaterFx() {
      if (!haisuiWaterOn() || !GM) return; const T = map.tile;
      for (const fl of GM.floods) { const lv = GM.level(fl), pv = prevLv.get(fl) || 0; prevLv.set(fl, lv); const rising = lv > pv + .05, a = fl.c0 * T, b = (fl.c1 + 1) * T;
        if (lv > 4 && Math.random() < (rising ? .9 : .25)) { const wx = rnd(a, b), y = haisuiSurface(wx); emit(wx, y + 4, rnd(-60, 60), rnd(rising ? 120 : 50, rising ? 300 : 140), .5, Math.random() < .6 ? 'rgba(235,245,255,.9)' : 'rgba(150,200,255,.8)', rnd(2, 3.5), 520); }
        if (rising && lv > 4) for (const ex of [a, b]) if (Math.random() < .5) emit(ex + rnd(-10, 10), haisuiSurface(ex) + 2, (ex === a ? -1 : 1) * rnd(20, 90), rnd(150, 320), .45, 'rgba(240,248,255,.9)', 3, 560); }
    }
    // 稲妻の線（ギザギザ）
    function zap(x0, y0, x1, y1, col, n) { cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = col; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x0, y0); for (let i = 1; i < n; i++) { const k = i / n; cx.lineTo(x0 + (x1 - x0) * k + rnd(-6, 6), y0 + (y1 - y0) * k + rnd(-8, 8)); } cx.lineTo(x1, y1); cx.stroke(); cx.lineWidth = 4; cx.strokeStyle = 'rgba(200,120,255,.25)'; cx.stroke(); cx.globalCompositeOperation = 'source-over'; }
    function drawArt() {
      const top = STAGE.artTop || 605; cx.fillStyle = '#0c0a26'; cx.fillRect(0, 0, VW, Math.max(0, sy(top)) + 2);
      const sm = cx.imageSmoothingEnabled; cx.imageSmoothingEnabled = false;
      STAGE.art.forEach((n, i) => { const x = sx(i * 2000); if (x > VW || x + 2000 < 0) return; cx.drawImage(ART[n], Math.floor(x), Math.floor(sy(top)), 2001, 668); });
      cx.imageSmoothingEnabled = sm;
      const bot = sy(top - 667); if (bot < VH) { cx.fillStyle = '#0a0820'; cx.fillRect(0, bot - 1, VW, VH - bot + 1); }   // 絵の下（水面の下・地面の下）
    }
    // 雨のビルの屋上：夜のビル街・遠くのネオン・月
    function drawOkujo() {
      const g = cx.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, '#0c0a24'); g.addColorStop(.6, '#1e1440'); g.addColorStop(1, '#3a1e4a'); cx.fillStyle = g; cx.fillRect(0, 0, VW, VH);
      cx.fillStyle = 'rgba(230,220,255,.85)'; cx.beginPath(); cx.arc(VW * .78 - camX * .02, 90, 26, 0, TAU); cx.fill(); cx.fillStyle = 'rgba(12,10,36,.9)'; cx.beginPath(); cx.arc(VW * .78 - camX * .02 + 10, 84, 24, 0, TAU); cx.fill();
      for (const [k, col, hBase, wd] of [[.12, '#140e2e', 300, 70], [.3, '#1c1438', 220, 90]]) {
        for (let i = -1; i < VW / wd + 2; i++) { const n = Math.floor((camX * k) / wd) + i, hh = hBase + ((n * 37) % 7) * 34 - camY * k * .3, x = i * wd - (camX * k) % wd; cx.fillStyle = col; cx.fillRect(x, VH - hh - 40, wd - 10, hh + 40);
          if (k > .2 && n % 3 === 0) { cx.fillStyle = 'rgba(255,90,200,.55)'; cx.fillRect(x + 8, VH - hh - 20, wd - 26, 8); } }
      }
    }
    // 排水路・増水した市街地：高架・街灯・雨の川面
    function drawHaisui() {
      const g = cx.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, '#0a0c24'); g.addColorStop(.6, '#161a3c'); g.addColorStop(1, '#1e2448'); cx.fillStyle = g; cx.fillRect(0, 0, VW, VH);
      for (let i = -1; i < VW / 80 + 2; i++) { const n = Math.floor((camX * .2) / 80) + i, hh = 200 + ((n * 53) % 6) * 30, x = i * 80 - (camX * .2) % 80; cx.fillStyle = '#121434'; cx.fillRect(x, VH - hh - 60, 72, hh + 60); cx.fillStyle = 'rgba(160,190,255,.25)'; if (n % 2) cx.fillRect(x + 12, VH - hh - 40, 8, 10); }
      const gy = 60; cx.fillStyle = '#10122c'; cx.fillRect(0, gy, VW, 40); for (let i = -1; i < VW / 300 + 2; i++) { const x = i * 300 - (camX * .6) % 300; cx.fillRect(x, gy + 40, 30, VH); }
      for (let i = -1; i < VW / 260 + 2; i++) { const x = i * 260 - (camX * .9) % 260 + 120, base = VH - 40 + camY * .2; cx.strokeStyle = '#3a3a52'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(x, base); cx.lineTo(x, base - 150); cx.lineTo(x + 18, base - 150); cx.stroke(); cx.fillStyle = 'rgba(255,220,150,.9)'; cx.beginPath(); cx.arc(x + 18, base - 146, 5, 0, TAU); cx.fill(); cx.fillStyle = 'rgba(255,220,150,.08)'; cx.beginPath(); cx.moveTo(x + 18, base - 146); cx.lineTo(x - 30, base); cx.lineTo(x + 66, base); cx.fill(); }
    }
    // 水（増水・大波）：波打つ水面・白い波頭・しぶき。下は絵の川に溶け込むよう、元の水面より下まで塗る。x0・x1 は画面の座標、yBase・lv は世界の高さ
    function drawWater(x0, x1, yBase, lv, below = 60) {   // below：元の水面より下を塗る深さ（部屋の床の上なら浅く）
      if (lv <= 1 || x1 <= x0) return;
      // 背景の絵（haisui_3 の水門の広間の水）から切り出した波の帯（assets/runner/haisui_water.webp：絵の半分の大きさ。2 倍で描く）を横に並べる。読めない時は下のコードの水
      const WT = ART.haisui_water;
      if (WT) {
        const ty = sy(yBase + lv) + Math.sin(t * 1.6) * 2, by = Math.min(VH, sy(yBase - below)), tw = WT.width * 2, th = WT.height * 2, top = ty - 22;
        cx.save(); cx.beginPath(); cx.rect(x0, top - 6, x1 - x0, by - top + 6); cx.clip();
        cx.imageSmoothingEnabled = false;
        const off = ((x0 + camX + t * 22) % tw + tw) % tw;
        for (let x = x0 - off; x < x1; x += tw) cx.drawImage(WT, x, top, tw, th);
        if (by > top + th - 2) { cx.fillStyle = '#0b196b'; cx.fillRect(x0, top + th - 2, x1 - x0, by - top - th + 2); }   // 帯より深い所は絵の深い水の色
        cx.restore(); return;
      }
      const ty = sy(yBase + lv), by = Math.min(VH, sy(yBase - below)), amp = Math.min(1, lv / 30);
      const wave = x => (Math.sin(x * .034 + t * 3.1) * 4 + Math.sin(x * .012 - t * 1.6) * 3 + Math.sin(x * .09 + t * 6) * 1.2) * amp;
      const g = cx.createLinearGradient(0, ty - 6, 0, by); g.addColorStop(0, 'rgba(110,130,235,.82)'); g.addColorStop(.18, 'rgba(58,66,180,.86)'); g.addColorStop(.7, 'rgba(32,26,110,.9)'); g.addColorStop(1, 'rgba(22,16,80,.55)');
      cx.fillStyle = g; cx.beginPath(); cx.moveTo(x0, by); for (let x = x0; x <= x1 + 5; x += 5) cx.lineTo(Math.min(x, x1), ty + wave(Math.min(x, x1) + camX)); cx.lineTo(x1, by); cx.closePath(); cx.fill();
      cx.strokeStyle = 'rgba(150,170,255,.28)'; cx.lineWidth = 2; cx.beginPath();   // 水の中の流れの筋
      for (let i = 0; i < (x1 - x0) / 40; i++) { const xx = x0 + ((i * 97 + t * 70) % (x1 - x0)), yy = ty + 14 + ((i * 37) % Math.max(10, by - ty - 20)); cx.moveTo(xx, yy); cx.lineTo(Math.min(x1, xx + 18 + (i % 3) * 8), yy); } cx.stroke();
      cx.strokeStyle = 'rgba(240,244,255,.95)'; cx.lineWidth = 3; cx.beginPath(); for (let x = x0; x <= x1; x += 4) cx.lineTo(x, ty + wave(x + camX)); cx.stroke();   // 波頭
      cx.fillStyle = 'rgba(235,240,255,.85)';
      for (let i = 0; i < (x1 - x0) / 12; i++) { const xx = x0 + ((i * 53 + t * 45) % (x1 - x0)), h2 = ((i * 7 + Math.floor(t * 12)) % 5); cx.fillRect(xx, ty + wave(xx + camX) - 3 - h2 * 2, 3, 3); }   // しぶき
    }
    // 面の仕掛け：帯電する床（流れる前にちらつく）・壊れる足場（揺れる）・ボスの部屋の看板（雷雲招来の間は帯電）
    function drawGimmicks() {
      if (!GM) return; const T = map.tile;
      for (const w of GM.winds) {   // 突風：吹く前は弱い風の帯が流れ始め、吹いている間は うねる風の帯が速く流れる（花びら・雨も流される）
        const on = GM.live(w), wn = GM.warn(w); if (!on && !wn) continue; const x0 = sx(w.c0 * T) - 120, x1 = sx((w.c1 + 1) * T) + 120, W2 = x1 - x0; if (x1 < 0 || x0 > VW) continue;
        cx.save(); cx.beginPath(); cx.rect(Math.max(0, x0), 0, Math.min(VW, x1) - Math.max(0, x0), VH); cx.clip();
        const n = on ? 9 : 3, sp = on ? 560 + w.force * 60 : 160;
        for (let i = 0; i < n; i++) { const len = (on ? 160 : 110) + (i * 47) % 120, xx = x0 + ((i * 211 + w.dir * t * sp) % (W2 + len) + W2 + len) % (W2 + len) - len / 2, yy = 40 + (i * 89) % Math.max(80, VH - 80); ribbon(xx, yy, len, on ? 6 + (i % 3) * 3 : 4, t * (on ? 6 : 3) + i, on ? .45 : .18, on ? 2.5 + (i % 2) : 1.5); }
        if (on) { cx.strokeStyle = 'rgba(220,210,255,.25)'; cx.lineWidth = 1; cx.beginPath(); for (let i = 0; i < 18; i++) { const xx = x0 + ((i * 97 + w.dir * t * 1100) % W2 + W2) % W2, yy = (i * 53) % VH; cx.moveTo(xx, yy); cx.lineTo(xx + w.dir * 26, yy + 2); } cx.stroke(); }   // 細かな ちり
        cx.restore();
      }
      for (const fl of GM.floods) {   // 増水：上がる前に水面がちらつく
        const lv = GM.level(fl), x0 = sx(fl.c0 * T), x1 = sx((fl.c1 + 1) * T), base = sy(fl.base);
        if (GM.warn(fl)) { cx.fillStyle = `rgba(230,236,255,${.35 + .35 * Math.sin(t * 24)})`; for (let xx = x0; xx < x1; xx += 22) cx.fillRect(xx + (Math.floor(t * 20) % 3) * 4, base - 3 - Math.abs(Math.sin(xx + t * 9)) * 6, 4, 3); }   // 上がる前：水面が泡立つ
        if (!haisuiWaterOn()) drawWater(x0, x1, fl.base, lv);
      }
      if (haisuiWaterOn()) drawWaterBody(haisuiSurface, VH, 1);   // 濁流の面：絵の水も増水も 1 枚の水面で（増水した所は なめらかに盛り上がる）
      for (const s2 of GM.strips) {
        const x0 = sx(s2.c0 * T), x1 = sx((s2.c1 + 1) * T), y = sy((s2.cy + 1) * T), on = GM.live(s2), wn = GM.warn(s2);
        if (x1 > -20 && x0 < VW + 20) {   // 流れている間は床の上を稲妻が走り続け、粒が飛ぶ。流れる前は小さな火花。止まっている間も弱く脈打つ
          cx.globalCompositeOperation = 'lighter';
          const g = cx.createLinearGradient(0, y - (on ? 46 : 16), 0, y); g.addColorStop(0, 'rgba(200,110,255,0)'); g.addColorStop(1, on ? 'rgba(220,140,255,.45)' : `rgba(180,90,240,${.08 + .06 * Math.sin(t * 3)})`); cx.fillStyle = g; cx.fillRect(x0, y - (on ? 46 : 16), x1 - x0, on ? 46 : 16);
          cx.globalCompositeOperation = 'source-over';
          if (on) { for (let i = 0; i < 3; i++) { const a = x0 + rnd(0, (x1 - x0) * .5); zap(a, y - 3, a + rnd(30, (x1 - x0) * .6), y - rnd(2, 22), i ? 'rgba(220,150,255,.85)' : 'rgba(255,250,200,.95)', 7); } if (Math.random() < .7) emit(rnd(s2.c0 * T, (s2.c1 + 1) * T), (s2.cy + 1) * T + 2, rnd(-60, 60), rnd(60, 200), .3, Math.random() < .5 ? '#fff6a0' : '#e0a0ff', 2, 500); }
          else if (wn && Math.random() < .5) zap(x0 + rnd(0, x1 - x0), y - 2, x0 + rnd(0, x1 - x0), y - rnd(3, 10), 'rgba(220,150,255,.7)', 3);
        }
        cx.fillStyle = '#1a1424'; cx.fillRect(x0, y - 4, x1 - x0, 6); for (let x = x0; x < x1; x += 20) { cx.fillStyle = on ? '#d080ff' : wn && Math.sin(t * 40) > 0 ? '#c060e0' : '#5a3a70'; cx.fillRect(x + 2, y - 3, 14, 3); }
        if (on) { cx.strokeStyle = 'rgba(220,150,255,.9)'; cx.lineWidth = 1.6; cx.beginPath(); for (let x = x0; x < x1; x += 16) { const h = 8 + Math.random() * 18; cx.moveTo(x, y - 2); cx.lineTo(x + 5, y - h); cx.lineTo(x + 9, y - h * .5); cx.lineTo(x + 14, y - h - 4); } cx.stroke(); cx.fillStyle = 'rgba(200,120,255,.18)'; cx.fillRect(x0, y - 26, x1 - x0, 24); }
      }
      for (const c of GM.crumbles) {
        if (c.st === 'gone') continue; const jit = c.st === 'shake' ? rnd(-2, 2) : 0, x0 = sx(c.c0 * T) + jit, w = (c.c1 - c.c0 + 1) * T, y = sy((c.cy + 1) * T);
        if (c.arena && STAGE.id === 'haisui') {   // 排水管の足場
          cx.fillStyle = '#4a5270'; cx.fillRect(x0, y, w, 16); cx.fillStyle = '#6a7298'; cx.fillRect(x0, y, w, 4); cx.fillStyle = '#2a3048'; for (let xx = 0; xx < w; xx += 30) cx.fillRect(x0 + xx, y, 5, 16);
          cx.strokeStyle = '#3a3e52'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x0 + 8, y + 16); cx.lineTo(x0 + 8, VH); cx.moveTo(x0 + w - 8, y + 16); cx.lineTo(x0 + w - 8, VH); cx.stroke();
        } else if (c.arena) {   // 吊られた看板「高電圧」
          cx.strokeStyle = '#4a3a60'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x0 + 10, y); cx.lineTo(x0 + 10, 0); cx.moveTo(x0 + w - 10, y); cx.lineTo(x0 + w - 10, 0); cx.stroke();
          cx.fillStyle = '#e8e0f0'; cx.fillRect(x0, y, w, T); cx.fillStyle = '#e8b830'; cx.fillRect(x0, y, w, 6); cx.fillStyle = '#c0203a'; cx.font = 'bold 18px sans-serif'; cx.textAlign = 'center'; cx.fillText('高電圧', x0 + w / 2, y + 29);
          if (GM.charged) { cx.fillStyle = 'rgba(210,130,255,.35)'; cx.fillRect(x0 - 3, y - 3, w + 6, T + 6); cx.strokeStyle = 'rgba(240,200,255,.95)'; cx.lineWidth = 1.5; cx.beginPath(); for (let x = x0; x < x0 + w; x += 14) { cx.moveTo(x, y); cx.lineTo(x + 4, y - 8 - Math.random() * 10); cx.lineTo(x + 9, y - 3); } cx.stroke(); }
        } else {         // 錆びた鉄の板（グレーチング）
          cx.fillStyle = '#5a4a5a'; cx.fillRect(x0, y, w, 12); cx.fillStyle = '#3a2e3a'; for (let x = 4; x < w; x += 8) cx.fillRect(x0 + x, y + 2, 3, 8);
          cx.fillStyle = '#8a6a5a'; cx.fillRect(x0, y, w, 2); if (c.st === 'shake') { cx.fillStyle = 'rgba(200,180,160,.6)'; cx.fillRect(x0 + rnd(0, w), y + 12 + rnd(0, 8), 2, 2); }
        }
      }
    }
    // 敵（仮の見た目）：雨坊主＝雨合羽の小さな坊主・からかさ＝一つ目の古い傘
    // 面ごとの敵の絵（コードで描く・仮）。原点は足もと、上が −
    const shadow = w => { cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.ellipse(0, 1, w, 3, 0, 0, TAU); cx.fill(); };
    const eyes = (e, y, c = '#0a0a18') => { cx.fillStyle = c; cx.fillRect(e.face * 3 - 5, y, 3, 4); cx.fillRect(e.face * 3 + 2, y, 3, 4); };
    const FOE_DRAW = {
      thrower(e, fl) {   // 瓦投げ：瓦の笠をかぶった小鬼。投げる前に腕を振りかぶる
        shadow(14); const tele = e.state === 'tele', k = tele ? Math.min(1, e.f / 24) : 0;
        cx.fillStyle = fl ? '#fff' : '#6a4a8a'; cx.beginPath(); cx.moveTo(-12, 0); cx.quadraticCurveTo(-13, -26, 0, -30); cx.quadraticCurveTo(13, -26, 12, 0); cx.closePath(); cx.fill();
        cx.fillStyle = fl ? '#fff' : '#3a3550'; cx.beginPath(); cx.moveTo(-18, -27); cx.lineTo(0, -42); cx.lineTo(18, -27); cx.closePath(); cx.fill();   // 瓦の笠
        cx.strokeStyle = '#8a86a8'; cx.lineWidth = 1; for (let i = -12; i <= 12; i += 6) { cx.beginPath(); cx.moveTo(i, -28 + Math.abs(i) * .1); cx.lineTo(i * .4, -38); cx.stroke(); }
        eyes(e, -22, '#ffd060');
        cx.save(); cx.translate(-e.face * 6, -20); cx.rotate(-e.face * (0.4 + k * 1.8)); cx.fillStyle = '#6a4a8a'; cx.fillRect(-2.5, -16, 5, 16); if (tele) { cx.fillStyle = '#5a5a70'; cx.fillRect(-7, -22, 14, 7); } cx.restore();
      },
      kite(e, fl) {   // 風凧：顔の描いた凧。尾が風になびく。撃つ前に光る
        cx.rotate(Math.sin(e.f * .06) * .2); const tele = e.state === 'tele';
        cx.strokeStyle = 'rgba(255,200,240,.7)'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(0, 0); for (let i = 1; i <= 5; i++) cx.lineTo(Math.sin(e.f * .15 + i) * 6 - e.face * i * 3, i * 7); cx.stroke();
        cx.fillStyle = fl || (tele && e.f % 6 < 3) ? '#fff' : '#d05a9a'; cx.beginPath(); cx.moveTo(0, -30); cx.lineTo(17, -12); cx.lineTo(0, 2); cx.lineTo(-17, -12); cx.closePath(); cx.fill();
        cx.strokeStyle = '#3a1030'; cx.lineWidth = 1.5; cx.stroke(); cx.beginPath(); cx.moveTo(0, -30); cx.lineTo(0, 2); cx.moveTo(-17, -12); cx.lineTo(17, -12); cx.stroke();
        cx.fillStyle = '#fff6e0'; cx.beginPath(); cx.arc(-6, -16, 3.5, 0, TAU); cx.arc(6, -16, 3.5, 0, TAU); cx.fill(); cx.fillStyle = '#1a0a10'; cx.fillRect(-6 + e.face, -17, 2, 3); cx.fillRect(6 + e.face, -17, 2, 3);
      },
      hopper(e, fl) {   // 泥がえる：跳ぶ前に縮む
        const sq = e.state === 'walk' ? Math.min(1, e.f / 54) * 4 : -3; shadow(13);
        cx.fillStyle = fl ? '#fff' : '#5a6a3a'; cx.beginPath(); cx.ellipse(0, -10 + sq * .5, 14 + sq * .4, 11 - sq * .5, 0, 0, TAU); cx.fill();
        cx.fillStyle = fl ? '#fff' : '#7a8a4a'; cx.beginPath(); cx.arc(-6, -20 + sq, 5, 0, TAU); cx.arc(6, -20 + sq, 5, 0, TAU); cx.fill();
        cx.fillStyle = '#fff6c0'; cx.beginPath(); cx.arc(-6 + e.face, -21 + sq, 2.6, 0, TAU); cx.arc(6 + e.face, -21 + sq, 2.6, 0, TAU); cx.fill();
        cx.fillStyle = 'rgba(90,70,40,.8)'; for (let i = 0; i < 4; i++) cx.fillRect(-10 + i * 6, -6 + (i % 2) * 3, 3, 3);   // 泥のはね
      },
      spout(e, fl) {   // 排水の目：壁の丸い排水口。開くと目がのぞく（開いている間だけ効く）
        const open = e.state === 'open' || e.state === 'tele', k = e.state === 'tele' ? Math.min(1, e.f / 30) : e.state === 'open' ? 1 : 0;
        cx.fillStyle = '#2a3040'; cx.beginPath(); cx.arc(0, -16, 18, 0, TAU); cx.fill(); cx.strokeStyle = fl ? '#fff' : '#8a96b0'; cx.lineWidth = 3; cx.stroke();
        cx.fillStyle = '#0a0e18'; cx.beginPath(); cx.arc(0, -16, 12, 0, TAU); cx.fill();
        if (open) { cx.fillStyle = '#ffe070'; cx.beginPath(); cx.ellipse(0, -16, 8, 6 * k, 0, 0, TAU); cx.fill(); cx.fillStyle = '#1a0a10'; cx.beginPath(); cx.arc(e.face * 2, -16, 2.5 * k, 0, TAU); cx.fill(); }
        cx.strokeStyle = '#5a6680'; cx.lineWidth = 2.5; for (let i = 0; i < 3; i++) { const yy = -24 + i * 8, w = Math.sqrt(Math.max(0, 144 - (yy + 16) ** 2)); if (!open || i !== 1) { cx.beginPath(); cx.moveTo(-w, yy); cx.lineTo(w, yy); cx.stroke(); } }   // 格子
        if (e.state === 'tele') { cx.fillStyle = 'rgba(150,200,255,.7)'; for (let i = 0; i < 3; i++) cx.fillRect(rnd(-10, 10), -30 - rnd(0, 10), 2, 4); }
      },
      crawler(e, fl) {   // 火花虫：ずんぐりした虫。まとう前にちらつき、まとう間は火花の輪
        shadow(13); const sp = e.state === 'spark', tele = e.state === 'tele';
        if (sp) { cx.strokeStyle = `rgba(255,240,120,${.5 + .5 * Math.sin(e.f)})`; cx.lineWidth = 2; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + e.f * .2; cx.beginPath(); cx.moveTo(Math.cos(a) * 16, -10 + Math.sin(a) * 14); cx.lineTo(Math.cos(a + .2) * 40, -10 + Math.sin(a + .2) * 36); cx.stroke(); } }
        cx.fillStyle = fl ? '#fff' : tele && e.f % 6 < 3 ? '#fff6a0' : '#3a3a5a'; cx.beginPath(); cx.ellipse(0, -9, 15, 9, 0, Math.PI, 0); cx.fill(); cx.fillRect(-15, -9, 30, 4);
        cx.fillStyle = '#ffd84a'; for (let i = -1; i <= 1; i++) cx.fillRect(i * 7 - 2, -15, 4, 3);
        cx.fillStyle = '#ff5a5a'; cx.fillRect(e.face * 11 - 2, -10, 4, 3);
        cx.strokeStyle = '#1a1a2a'; cx.lineWidth = 2; for (let i = -1; i <= 1; i++) { cx.beginPath(); cx.moveTo(i * 8, -5); cx.lineTo(i * 8 + Math.sin(e.f * .4 + i) * 3, 0); cx.stroke(); }
      },
      tsumuji(e, fl) {   // つむじ坊：目のある小さな竜巻。ふくらむ前に回りが速くなり、ふくらむと大きく
        const big = e.state === 'pull' ? 1.5 : e.state === 'tele' ? 1 + e.f / 44 : 1, sp = e.f * (e.state === 'walk' ? .3 : .6);
        cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(0, 1, 12 * big, 3, 0, 0, TAU); cx.fill();
        for (let i = 0; i < 6; i++) { const yy = -4 - i * 5.5 * big, w = (5 + i * 2.6) * big, a = sp + i * .9; cx.strokeStyle = fl ? '#fff' : i % 2 ? 'rgba(220,200,255,.85)' : 'rgba(170,150,240,.8)'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(Math.sin(a) * 2, yy, w, 2.6 * big, 0, a % TAU, a % TAU + 4.6); cx.stroke(); }
        cx.fillStyle = '#fff6c0'; cx.fillRect(-5 + e.face * 2, -20 * big, 3, 3); cx.fillRect(2 + e.face * 2, -20 * big, 3, 3);
        if (e.state === 'pull') { cx.strokeStyle = 'rgba(220,210,255,.4)'; cx.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const r = 60 + ((e.f * 3 + i * 25) % 110); cx.beginPath(); cx.arc(0, -18, 110 - r + 20, 0, TAU); cx.stroke(); } }   // 吸い込む輪
      },
      karasu(e, fl) {   // 鳥居烏：黒い烏。とまっている間は羽をたたみ、降りる時は羽を広げる
        const open = e.state === 'dive' || e.state === 'back', fla = Math.sin(e.f * .6) * 6;
        cx.fillStyle = fl ? '#fff' : '#1a1428'; cx.beginPath(); cx.ellipse(0, -9, 10, 7, 0, 0, TAU); cx.fill();
        cx.beginPath(); cx.arc(e.face * 8, -14, 5, 0, TAU); cx.fill();
        cx.fillStyle = '#e8b830'; cx.beginPath(); cx.moveTo(e.face * 12, -15); cx.lineTo(e.face * 18, -13); cx.lineTo(e.face * 12, -12); cx.fill();
        cx.fillStyle = '#ff4a5a'; cx.fillRect(e.face * 9 - 1, -16, 2, 2);
        cx.fillStyle = fl ? '#fff' : '#2a2040'; if (open) { cx.beginPath(); cx.moveTo(-4, -11); cx.lineTo(-22, -16 - fla); cx.lineTo(-14, -5); cx.closePath(); cx.moveTo(4, -11); cx.lineTo(22, -16 - fla); cx.lineTo(14, -5); cx.closePath(); cx.fill(); }
        else { cx.beginPath(); cx.ellipse(-e.face * 3, -8, 9, 4, -e.face * .3, 0, TAU); cx.fill(); cx.strokeStyle = '#3a3050'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(-3, -2); cx.lineTo(-3, 1); cx.moveTo(3, -2); cx.lineTo(3, 1); cx.stroke(); }
        if (e.state === 'wait') { cx.fillStyle = '#ff4a5a'; cx.font = 'bold 12px sans-serif'; cx.textAlign = 'center'; cx.fillText('!', 0, -26); }
      },
      gomi(e, fl, small) {   // ごみ袋坊：口を結んだ紫のごみ袋のかたまり。転がる
        const k = small ? .6 : 1; shadow(13 * k); cx.save(); cx.translate(0, -12 * k); cx.rotate(small ? Math.sin(e.f * .3) * .3 : (e.roll || 0));
        cx.fillStyle = fl ? '#fff' : '#5a4a7a'; cx.beginPath(); cx.ellipse(0, 0, 14 * k, 12 * k, 0, 0, TAU); cx.fill();
        cx.fillStyle = fl ? '#fff' : '#7a6a9a'; cx.beginPath(); cx.ellipse(-4 * k, -4 * k, 6 * k, 4 * k, -.4, 0, TAU); cx.fill();
        cx.strokeStyle = '#2a2040'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(-8 * k, 4 * k); cx.quadraticCurveTo(0, 9 * k, 8 * k, 3 * k); cx.stroke();
        cx.fillStyle = '#5a4a7a'; cx.beginPath(); cx.moveTo(0, -11 * k); cx.lineTo(-5 * k, -17 * k); cx.lineTo(0, -14 * k); cx.lineTo(5 * k, -17 * k); cx.closePath(); cx.fill();   // 結び目
        cx.restore(); cx.fillStyle = '#ffd060'; cx.fillRect(e.face * 4 * k - 4, -14 * k, 3, 3); cx.fillRect(e.face * 4 * k + 2, -14 * k, 3, 3);
      },
      gomi_s(e, fl) { FOE_DRAW.gomi(e, fl, true); },
      koi(e, fl) {   // しぶき鯉：水の中は泡だけ。跳ぶ間は弧に沿って体を傾ける
        if (e.state === 'under') return;
        if (e.state === 'tele') { cx.fillStyle = 'rgba(220,235,255,.85)'; for (let i = 0; i < 6; i++) { const r = 2 + ((e.f + i * 5) % 6); cx.beginPath(); cx.arc(-14 + i * 6, 22 - ((e.f * 2 + i * 7) % 14), r * .5, 0, TAU); cx.fill(); } return; }
        cx.rotate(Math.atan2(-e.vy, Math.abs(e.vx) + 2) * (e.face || 1));
        cx.fillStyle = fl ? '#fff' : '#6a7aa8'; cx.beginPath(); cx.ellipse(0, -11, 17, 8, 0, 0, TAU); cx.fill();
        cx.fillStyle = fl ? '#fff' : '#a8b8e0'; cx.beginPath(); cx.ellipse(2 * e.face, -8, 11, 4, 0, 0, TAU); cx.fill();
        cx.fillStyle = fl ? '#fff' : '#4a5a88'; cx.beginPath(); cx.moveTo(-e.face * 15, -11); cx.lineTo(-e.face * 26, -19); cx.lineTo(-e.face * 24, -11); cx.lineTo(-e.face * 26, -3); cx.closePath(); cx.fill();   // 尾びれ
        cx.fillStyle = '#ffffff'; cx.beginPath(); cx.arc(e.face * 10, -13, 2.6, 0, TAU); cx.fill(); cx.fillStyle = '#10142a'; cx.beginPath(); cx.arc(e.face * 10.5, -13, 1.3, 0, TAU); cx.fill();
        cx.strokeStyle = 'rgba(220,235,255,.7)'; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(e.face * 15, -9); cx.lineTo(e.face * 20, -6); cx.stroke();   // ひげ
      },
      nezumi(e, fl) {   // 電線ねずみ：灰色のねずみ。尾が電線で、先が光る
        const run = Math.sin(e.f * .8) * 2;
        if (e.state === 'run') { cx.strokeStyle = 'rgba(40,40,60,.9)'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(-60, -2); cx.lineTo(60, -2); cx.stroke(); }   // 走っている電線
        cx.fillStyle = fl ? '#fff' : '#8a8a9a'; cx.beginPath(); cx.ellipse(0, -8, 11, 7, 0, 0, TAU); cx.fill(); cx.beginPath(); cx.ellipse(e.face * 9, -10, 6, 5, 0, 0, TAU); cx.fill();
        cx.fillStyle = '#e8a0b0'; cx.beginPath(); cx.arc(e.face * 5, -16, 3, 0, TAU); cx.fill();
        cx.fillStyle = '#10142a'; cx.fillRect(e.face * 11 - 1, -12, 2, 2);
        cx.strokeStyle = '#3a3a50'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(-e.face * 10, -6); cx.quadraticCurveTo(-e.face * 20, -16 + run, -e.face * 28, -8); cx.stroke();
        cx.fillStyle = Math.sin(e.f * .5) > 0 ? '#fff6a0' : '#ffd84a'; cx.beginPath(); cx.arc(-e.face * 28, -8, 3, 0, TAU); cx.fill();   // 尾の先の火花
        if (e.state === 'fall') { cx.strokeStyle = '#fff6a0'; cx.lineWidth = 1.5; for (let i = 0; i < 4; i++) { cx.beginPath(); cx.moveTo(rnd(-12, 12), rnd(-20, 0)); cx.lineTo(rnd(-16, 16), rnd(-24, 4)); cx.stroke(); } }
      },
      pachi(e, fl) {   // ぱちぱち玉：小さな電気の玉。弾ける前は ちらつく
        const fz = e.state === 'fuse', k = fz ? 1 + e.f / 30 : 1, y = -12;
        cx.globalCompositeOperation = 'lighter'; const g = cx.createRadialGradient(0, y, 0, 0, y, 22 * k); g.addColorStop(0, 'rgba(255,246,160,.9)'); g.addColorStop(.4, 'rgba(255,216,74,.4)'); g.addColorStop(1, 'rgba(255,216,74,0)'); cx.fillStyle = g; cx.fillRect(-24 * k, y - 24 * k, 48 * k, 48 * k); cx.globalCompositeOperation = 'source-over';
        cx.fillStyle = fl || (fz && e.f % 4 < 2) ? '#ffffff' : '#ffe070'; cx.beginPath(); cx.arc(0, y, 8 * k, 0, TAU); cx.fill();
        cx.strokeStyle = '#fff6c0'; cx.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const a = i * 1.26 + e.f * .3; cx.beginPath(); cx.moveTo(Math.cos(a) * 8 * k, y + Math.sin(a) * 8 * k); cx.lineTo(Math.cos(a + .3) * 15 * k, y + Math.sin(a + .3) * 15 * k); cx.stroke(); }
        cx.fillStyle = '#5a3a10'; cx.fillRect(-4, y - 2, 2, 3); cx.fillRect(2, y - 2, 2, 3);
      },
      shield(e, fl) {   // 碍子の盾：碍子（白い陶器の傘）を重ねた盾を前に構える
        shadow(16);
        cx.fillStyle = fl ? '#fff' : '#4a4a68'; cx.fillRect(-10, -40, 20, 40); cx.fillStyle = '#2a2a40'; cx.fillRect(-10, -4, 9, 4); cx.fillRect(1, -4, 9, 4);
        eyes(e, -34, '#7af0ff');
        const fx = e.face * 14; cx.fillStyle = '#e8ecf4'; for (let i = 0; i < 4; i++) { cx.beginPath(); cx.ellipse(fx, -40 + i * 11, 7, 6, 0, 0, TAU); cx.fill(); }
        cx.strokeStyle = '#9aa0b8'; cx.lineWidth = 1.5; for (let i = 0; i < 4; i++) { cx.beginPath(); cx.ellipse(fx, -40 + i * 11, 7, 6, 0, 0, TAU); cx.stroke(); }
        if (e.f < 8 && !e.dead) { cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(fx + e.face * 4, -24, 14 + e.f, -1.2, 1.2); cx.stroke(); }   // 防いだ光
      },
    };
    // ── 面ごとの敵：利用者の絵（assets/runner/foes.webp・.json。緑の地から切り出した 1 枚絵。どれも左向き）に、コードで動きをつける ──
    //   1 枚の絵を、状態ごとに 伸び縮み・傾き・揺れ・光らせて動かす（跳ぶ前に縮む・振りかぶる・羽ばたく・回る など）。絵が読めない時は今までのコードの絵
    let FSPR = null;
    // 名前の絵を、足もと（下のまん中）を原点に描く。o：sx・sy 伸び縮み・rot 傾き（足もと中心）・cy 傾きの中心を真ん中に・dx/dy ずらし・face 向き・white 光
    function fspr(name, e, o = {}) {
      const f = FSPR.F[name]; if (!f) return; const k = FSPR.k, w = f[2] * k, h = f[3] * k, face = o.face ?? (e.face || -1);
      cx.save(); cx.translate(o.dx || 0, o.dy || 0);
      if (o.rot) { if (o.cy) { cx.translate(0, -h / 2); cx.rotate(o.rot); cx.translate(0, h / 2); } else cx.rotate(o.rot); }
      cx.scale((face > 0 ? -1 : 1) * (o.sx || 1), o.sy || 1);
      cx.drawImage(FSPR.img, f[0], f[1], f[2], f[3], -w / 2, -h, w, h);
      if (o.white) { cx.globalCompositeOperation = 'lighter'; const a0 = cx.globalAlpha; cx.globalAlpha = a0 * o.white; cx.drawImage(FSPR.img, f[0], f[1], f[2], f[3], -w / 2, -h, w, h); cx.globalAlpha = a0; cx.globalCompositeOperation = 'source-over'; }
      cx.restore();
    }
    const hitW = fl => (fl ? .8 : 0);   // 当たった時に白く光る
    const FOE_SPR = {
      // 屋上
      thrower(e, fl) {   // 瓦投げ：予兆の間は振りかぶって後ろへ反る → 投げた直後は前へ乗り出す
        const tele = e.state === 'tele', k = tele ? Math.min(1, e.f / 24) : 0, after = !tele && e.cd > RunnerEnemies.TYPES.thrower.every - 10 ? 1 - (RunnerEnemies.TYPES.thrower.every - e.cd) / 10 : 0;
        shadow(16); fspr('thrower', e, { rot: (k * .22 - after * .18) * (e.face > 0 ? -1 : 1) * -1, sy: 1 + Math.sin(e.f * .12) * .02 - k * .05, white: hitW(fl) || (tele && e.f > 16 && e.f % 4 < 2 ? .35 : 0) });
      },
      kite(e, fl) {   // 風凧：風にあおられて揺れ、撃つ前は光る
        const tele = e.state === 'tele'; fspr('kite', e, { dy: 14, rot: Math.sin(e.f * .06) * .18, cy: true, sy: 1 + Math.sin(e.f * .11) * .04, white: hitW(fl) || (tele && e.f % 6 < 3 ? .5 : 0) });
      },
      tsumuji(e, fl) {   // つむじ坊：回りながら揺れる。予兆でふくらみ、吸う間は大きく速く回る
        const st = e.state, k = st === 'pull' ? 1.3 : st === 'tele' ? 1 + .3 * e.f / 22 : 1, sp = st === 'walk' ? .45 : 1.1;
        if (st === 'pull') { cx.strokeStyle = 'rgba(220,210,255,.4)'; cx.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const r = 20 + ((e.f * 3 + i * 25) % 110); cx.beginPath(); cx.arc(0, -30, 130 - r, 0, TAU); cx.stroke(); } }
        fspr('tsumuji', e, { sx: k * (1 + Math.sin(e.f * sp) * .08), sy: k, dx: Math.sin(e.f * sp * .7) * 3, face: Math.sin(e.f * sp * .5) > 0 ? 1 : -1, white: hitW(fl) });
      },
      karasu(e, fl) {   // 鳥居烏：とまっている間は首を動かし、降りる・戻る間は羽ばたく
        if (e.state === 'dive' || e.state === 'back') { const fla = Math.sin(e.f * .9); fspr('karasu_fly', e, { dy: 18, sy: 1 + fla * .14, sx: 1 - fla * .05, rot: e.state === 'dive' ? .25 * (e.face > 0 ? 1 : -1) : 0, cy: true, white: hitW(fl) }); return; }
        fspr('karasu', e, { dy: 6, rot: Math.sin(e.f * .07) * .04, cy: true, white: hitW(fl) });
        if (e.state === 'wait') { cx.fillStyle = '#ff4a5a'; cx.font = 'bold 13px sans-serif'; cx.textAlign = 'center'; cx.fillText('!', 0, -40); }
      },
      // 排水路
      hopper(e, fl) {   // 泥がえる：跳ぶ前に縮み、跳ぶ間は伸びる
        const D = RunnerEnemies.TYPES.hopper, air = e.state === 'hop', k = !air ? Math.max(0, (e.f - (D.wait - 18)) / 18) : 0;
        shadow(18); fspr('hopper', e, { sy: air ? 1.12 : 1 - Math.min(1, k) * .16 + Math.sin(e.f * .15) * .02, sx: air ? .9 : 1 + Math.min(1, k) * .08, rot: air ? (e.vy > 0 ? -.15 : .12) * (e.face > 0 ? -1 : 1) : 0, cy: air, white: hitW(fl) });
      },
      spout(e, fl) {   // 排水の目：閉じている間は目に蓋（暗い格子）。開く前は震えて、蓋が上がる
        const st = e.state, k = st === 'tele' ? Math.min(1, e.f / 30) : st === 'open' ? 1 : 0, f0 = FSPR.F.spout, h = f0[3] * FSPR.k;
        fspr('spout', e, { dx: st === 'tele' ? Math.sin(e.f * 1.3) * 1.5 : 0, white: hitW(fl) });
        if (k < 1) { const cxp = (e.face > 0 ? 1 : -1) * -h * .04, cyp = -h * .5, r = h * .3; cx.save(); cx.beginPath(); cx.arc(cxp, cyp, r, 0, TAU); cx.clip(); cx.fillStyle = 'rgba(30,34,52,.94)'; cx.fillRect(cxp - r, cyp - r, r * 2, r * 2 * (1 - k)); cx.strokeStyle = '#5a6680'; cx.lineWidth = 2; for (let i = -2; i <= 2; i++) { cx.beginPath(); cx.moveTo(cxp + i * r * .4, cyp - r); cx.lineTo(cxp + i * r * .4, cyp - r + r * 2 * (1 - k)); cx.stroke(); } cx.restore(); }   // 蓋（下から上がる）
        if (st === 'tele') { cx.fillStyle = 'rgba(150,200,255,.75)'; for (let i = 0; i < 3; i++) cx.fillRect(rnd(-12, 12), -h - rnd(0, 10), 2, 4); }
      },
      gomi(e, fl) { shadow(16); fspr('gomi', e, { rot: Math.sin(e.f * .2) * .12, sy: 1 - Math.abs(Math.sin(e.f * .2)) * .06, sx: 1 + Math.abs(Math.sin(e.f * .2)) * .04, white: hitW(fl) }); },   // ごみ袋坊：揺れながら転がる
      gomi_s(e, fl) { const air = e.state === 'hop'; shadow(9); fspr('gomi_s', e, { sy: air ? 1.15 : 1 + Math.sin(e.f * .3) * .05, sx: air ? .9 : 1, rot: air ? Math.sin(e.f * .4) * .3 : 0, cy: true, white: hitW(fl) }); },
      koi(e, fl) {   // しぶき鯉：水の中は泡だけ。跳ぶ間は弧に沿って体の向きを変え、尾を振る
        if (e.state === 'under') return;
        if (e.state === 'tele') { cx.fillStyle = 'rgba(220,235,255,.85)'; for (let i = 0; i < 6; i++) { const r = 2 + ((e.f + i * 5) % 6); cx.beginPath(); cx.arc(-14 + i * 6, 22 - ((e.f * 2 + i * 7) % 14), r * .5, 0, TAU); cx.fill(); } return; }
        const J = RunnerEnemies.TYPES.koi.jump, v = Math.max(-1, Math.min(1, e.vy / J)), rot = (1 - v) * Math.PI / 2 * (e.face > 0 ? 1 : -1);
        fspr('koi', e, { dy: 24, rot, cy: true, sx: 1 + Math.sin(e.f * .5) * .04, white: hitW(fl) });
      },
      // 送電区
      crawler(e, fl) {   // 火花虫：歩くと小刻みに揺れる。火花をまとう前は黄色く光り、まとう間は震えて火花の輪
        const sp = e.state === 'spark', tele = e.state === 'tele';
        if (sp) { cx.strokeStyle = `rgba(255,240,120,${.5 + .5 * Math.sin(e.f)})`; cx.lineWidth = 2; for (let i = 0; i < 8; i++) { const a2 = i / 8 * TAU + e.f * .2; cx.beginPath(); cx.moveTo(Math.cos(a2) * 18, -14 + Math.sin(a2) * 14); cx.lineTo(Math.cos(a2 + .2) * 42, -14 + Math.sin(a2 + .2) * 36); cx.stroke(); } }
        shadow(18); fspr('crawler', e, { dy: e.state === 'walk' ? -Math.abs(Math.sin(e.f * .6)) * 1.5 : 0, dx: sp ? Math.sin(e.f * 2) * 1.5 : 0, white: hitW(fl) || (tele && e.f % 6 < 3 ? .6 : 0) || (sp ? .25 + .2 * Math.sin(e.f) : 0) });
      },
      shield(e, fl) {   // 碍子の盾：一歩ずつ踏みしめて寄る。防いだ時は盾が光って少し下がる
        const blk = e.f < 8 && !e.dead && e.f >= 0 && e.blocked; shadow(20);
        fspr('shield', e, { dy: -Math.abs(Math.sin(e.f * .12)) * 2, rot: Math.sin(e.f * .12) * .03, dx: blk ? (e.face > 0 ? -3 : 3) : 0, white: hitW(fl) || (blk ? .45 * (1 - e.f / 8) : 0) });
      },
      nezumi(e, fl) {   // 電線ねずみ：跳ねるように走る。高い所では電線の上、落ちる間はくるっと回る
        if (e.state === 'run') { cx.strokeStyle = 'rgba(40,40,60,.9)'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(-70, 0); cx.lineTo(70, 0); cx.stroke(); }
        const fall = e.state === 'fall'; fspr('nezumi', e, { dy: -Math.abs(Math.sin(e.f * .7)) * 3, rot: fall ? e.f * .25 : Math.sin(e.f * .7) * .06, cy: fall, white: hitW(fl) });
        if (fall) { cx.strokeStyle = '#fff6a0'; cx.lineWidth = 1.5; for (let i = 0; i < 3; i++) { cx.beginPath(); cx.moveTo(rnd(-14, 14), rnd(-24, 0)); cx.lineTo(rnd(-18, 18), rnd(-28, 4)); cx.stroke(); } }
      },
      pachi(e, fl) {   // ぱちぱち玉：脈打ってゆっくり回る。弾ける前は白く ちらついて ふくらむ
        const fz = e.state === 'fuse', k = (fz ? 1 + e.f / 40 : 1) * (1 + Math.sin(e.f * .3) * .06);
        fspr('pachi', e, { dy: 22, sx: k, sy: k, rot: e.f * .03, cy: true, white: hitW(fl) || (fz && e.f % 4 < 2 ? .9 : .15 + .15 * Math.sin(e.f * .5)) });
      },
    };
    // 敵の弾
    function drawFoeShots() {
      if (!E) return;
      for (const s of E.shots) { const x = sx(s.x), y = sy(s.y);
        if (s.kind === 'tile') { cx.save(); cx.translate(x, y); cx.rotate(s.life * .3); cx.fillStyle = '#5a5a70'; cx.fillRect(-9, -5, 18, 10); cx.strokeStyle = '#9a9ab8'; cx.lineWidth = 1.5; cx.strokeRect(-9, -5, 18, 10); cx.restore(); }
        else if (s.kind === 'gust') { cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(-s.vy, s.vx)); cx.fillStyle = 'rgba(255,190,240,.9)'; cx.beginPath(); cx.moveTo(-14, -9); cx.quadraticCurveTo(14, 0, -14, 9); cx.quadraticCurveTo(0, 0, -14, -9); cx.fill(); cx.restore(); }
        else if (s.kind === 'spark') { cx.strokeStyle = '#fff6a0'; cx.lineWidth = 2.5; cx.beginPath(); cx.moveTo(x - 9, y); cx.lineTo(x - 3, y - 5); cx.lineTo(x + 2, y + 4); cx.lineTo(x + 9, y - 2); cx.stroke(); cx.fillStyle = 'rgba(255,224,112,.5)'; cx.beginPath(); cx.arc(x, y, 7, 0, TAU); cx.fill(); }
        else { cx.fillStyle = 'rgba(150,200,255,.95)'; cx.beginPath(); cx.arc(x, y, 7, 0, TAU); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.6)'; cx.beginPath(); cx.arc(x - 2, y - 2, 2.5, 0, TAU); cx.fill(); }
      }
    }
    // 隠しアイテム・のど飴・ひびの入った壁
    function drawItems() {
      for (const it of items) { if (it.got) continue; const x = sx(it.x), y = sy(it.y + 20 + Math.sin(t * 3) * 4);
        cx.globalCompositeOperation = 'lighter'; const g = cx.createRadialGradient(x, y, 0, x, y, 30); g.addColorStop(0, it.kind === 'charm' ? 'rgba(255,120,190,.55)' : 'rgba(255,224,112,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = g; cx.fillRect(x - 30, y - 30, 60, 60); cx.globalCompositeOperation = 'source-over';
        if (it.kind === 'charm') { cx.fillStyle = '#e8406a'; cx.beginPath(); cx.moveTo(x - 9, y - 10); cx.lineTo(x + 9, y - 10); cx.lineTo(x + 9, y + 10); cx.quadraticCurveTo(x, y + 15, x - 9, y + 10); cx.closePath(); cx.fill(); cx.strokeStyle = '#ffd060'; cx.lineWidth = 1.5; cx.stroke(); cx.fillStyle = '#ffd060'; cx.fillRect(x - 5, y - 5, 10, 2); cx.fillRect(x - 1, y - 7, 2, 12); cx.strokeStyle = '#fff'; cx.beginPath(); cx.moveTo(x, y - 10); cx.quadraticCurveTo(x - 6, y - 18, x, y - 20); cx.quadraticCurveTo(x + 6, y - 18, x, y - 10); cx.stroke(); }   // お守り
        else { cx.fillStyle = '#ffe070'; cx.fillRect(x - 6, y - 10, 12, 22); cx.fillStyle = '#fff6c0'; cx.fillRect(x - 3, y - 15, 6, 5); cx.fillStyle = '#c86a10'; cx.fillRect(x - 6, y, 12, 5); cx.fillStyle = 'rgba(255,255,255,.6)'; cx.fillRect(x - 4, y - 8, 2, 14); }   // 予備のドリンク
      }
      for (const d of drops) { const x = sx(d.x), y = sy(d.y + 8), bl = d.t > 7 && Math.sin(t * 30) > 0; if (bl) continue; cx.fillStyle = '#ffb040'; cx.beginPath(); cx.arc(x, y, 6, 0, TAU); cx.fill(); cx.fillStyle = '#fff3c0'; cx.beginPath(); cx.arc(x - 2, y - 2, 2, 0, TAU); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x - 10, y); cx.lineTo(x - 6, y - 3); cx.lineTo(x - 6, y + 3); cx.closePath(); cx.moveTo(x + 10, y); cx.lineTo(x + 6, y - 3); cx.lineTo(x + 6, y + 3); cx.closePath(); cx.stroke(); }   // のど飴（包み紙）
      const T = map ? map.tile : 40;
      for (const k of cracks) { if (k.broken) continue; const x = sx(k.c * T), y0 = sy((k.cy1 + 1) * T), y1 = sy(k.cy0 * T);
        cx.fillStyle = '#4a4560'; cx.fillRect(x, y0, T, y1 - y0); cx.strokeStyle = '#2a2638'; cx.lineWidth = 2; for (let y = y0; y < y1; y += T / 2) { cx.strokeRect(x + ((y / (T / 2)) % 2 ? 0 : -T / 2), y, T, T / 2); }
        cx.strokeStyle = '#d8d0f0'; cx.lineWidth = 1.5; for (let i = 0; i < (y1 - y0) / T; i++) { const yy = y1 - (i + .5) * T; cx.beginPath(); cx.moveTo(x + 8, yy - 14); cx.lineTo(x + 18, yy - 2); cx.lineTo(x + 12, yy + 6); cx.lineTo(x + 26, yy + 16); cx.moveTo(x + 18, yy - 2); cx.lineTo(x + 32, yy - 8); cx.stroke(); }   // ひび
      }
    }
    function drawFoes() {
      drawItems();
      drawFoeShots();
      for (const e of foes) {
        const x = sx(e.x), y = sy(e.y), a = e.dead ? Math.max(0, 1 - e.deadF / RunnerEnemies.DEATH_F) : 1, fl = e.hitT > 6;
        cx.globalAlpha = a; cx.save(); cx.translate(x, y); if (e.dead) cx.scale(1 + e.deadF * .03, 1 - e.deadF * .03);
        if (FSPR && FOE_SPR[e.type]) { FOE_SPR[e.type](e, fl, a);
        } else if (e.type === 'walker') {
          const bob = Math.abs(Math.sin(e.f * .2)) * 2;
          cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.ellipse(0, 1, 14, 3, 0, 0, TAU); cx.fill();
          cx.fillStyle = fl ? '#ffffff' : '#3a6a8a'; cx.beginPath(); cx.moveTo(-14, 0); cx.quadraticCurveTo(-12, -30 - bob, 0, -36 - bob); cx.quadraticCurveTo(12, -30 - bob, 14, 0); cx.closePath(); cx.fill();
          cx.fillStyle = fl ? '#ffffff' : '#5a9ac0'; cx.beginPath(); cx.arc(0, -26 - bob, 11, Math.PI, 0); cx.fill();
          cx.fillStyle = '#0a0a18'; cx.fillRect(e.face * 3 - 5, -24 - bob, 3, 4); cx.fillRect(e.face * 3 + 2, -24 - bob, 3, 4);
        } else if (FOE_DRAW[e.type]) { FOE_DRAW[e.type](e, fl);
        } else {
          const tilt = e.state === 'dive' ? .5 * Math.sign(e.vx || 1) : Math.sin(e.f * .07) * .15;
          cx.rotate(tilt);
          cx.fillStyle = fl ? '#ffffff' : '#b04a5a'; cx.beginPath(); cx.moveTo(-18, -8); cx.quadraticCurveTo(0, -34, 18, -8); cx.closePath(); cx.fill();
          cx.strokeStyle = '#3a1a20'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(0, -8); cx.lineTo(0, 8); cx.stroke();
          cx.fillStyle = '#fff6e0'; cx.beginPath(); cx.arc(0, -16, 5, 0, TAU); cx.fill(); cx.fillStyle = '#1a0a10'; cx.beginPath(); cx.arc(e.face * 1.5, -16, 2.2, 0, TAU); cx.fill();
          cx.fillStyle = '#e8a0a8'; cx.fillRect(4, -10, 6, 3);
        }
        cx.restore(); cx.globalAlpha = 1;
      }
    }
    // ボス：利用者のドット絵（assets/runner/<id>.webp。どれも左向き）。大きさは bosses.js の表の scale。読めない時は形だけの代わり
    function drawBoss() {
      if (!boss) return;
      // 雷雲招来：部屋の上に雷雲
      if (boss.state === 'storm' || boss.state === 'storm_tele') { const a = boss.state === 'storm' ? .85 : Math.min(.85, boss.f / 50); cx.fillStyle = `rgba(30,16,50,${a})`; const x0 = sx(AR.x0), x1 = sx(AR.x1); for (let x = x0; x < x1; x += 46) { cx.beginPath(); cx.arc(x + 20, 30 + Math.sin(x * .07 + t) * 8, 40, 0, TAU); cx.fill(); } if (boss.state === 'storm' && Math.random() < .08) { cx.fillStyle = 'rgba(220,180,255,.15)'; cx.fillRect(0, 0, VW, VH); } }
      for (const sh of BZ.shots) {
        const x = sx(sh.x), y = sy(sh.y);
        if (sh.kind === 'wave') { cx.fillStyle = 'rgba(255,220,120,.9)'; cx.beginPath(); cx.moveTo(x - 14, y); cx.lineTo(x - 6, y - 26); cx.lineTo(x, y - 12); cx.lineTo(x + 6, y - 30); cx.lineTo(x + 14, y); cx.closePath(); cx.fill(); }
        else if (sh.kind === 'spark') { cx.fillStyle = '#f0d0ff'; cx.beginPath(); cx.arc(x, y, 6, 0, TAU); cx.fill(); cx.strokeStyle = 'rgba(200,120,255,.9)'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x - 10, y + rnd(-6, 6)); cx.lineTo(x, y); cx.lineTo(x + 10, y + rnd(-6, 6)); cx.stroke(); }
        else if (sh.kind === 'burst') { cx.strokeStyle = `rgba(230,170,255,${sh.life / 16})`; cx.lineWidth = 6; cx.beginPath(); cx.arc(x, y, sh.r, 0, TAU); cx.stroke(); cx.lineWidth = 2; cx.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; cx.moveTo(x + Math.cos(a) * sh.r * .4, y + Math.sin(a) * sh.r * .4); cx.lineTo(x + Math.cos(a + .2) * sh.r, y + Math.sin(a + .2) * sh.r); } cx.stroke(); }
        else if (sh.kind === 'melee') { if (sh.owner && sh.owner.id === 'kazegiri') { const f = sh.owner.face; cx.strokeStyle = 'rgba(255,140,230,.85)'; cx.lineWidth = 4; cx.beginPath(); cx.ellipse(x, y - sh.h / 2, sh.w, sh.h / 2, 0, f > 0 ? -1.4 : Math.PI - 1.4, f > 0 ? 1.4 : Math.PI + 1.4); cx.stroke(); } else { cx.fillStyle = 'rgba(120,170,255,.45)'; cx.beginPath(); cx.ellipse(x, y - sh.h / 2, sh.w, sh.h / 2, 0, 0, TAU); cx.fill(); } }
        else if (sh.kind === 'ring') { cx.strokeStyle = 'rgba(255,170,235,.55)'; cx.lineWidth = 3; for (let i = 0; i < 3; i++) { const a0 = t * 9 + i * 2.1; cx.beginPath(); cx.arc(x, y, sh.r * (.75 + i * .12), a0, a0 + 1.6); cx.stroke(); } }
        else if (sh.kind === 'blade') { cx.save(); cx.translate(x, y); cx.scale(Math.sign(sh.vx) || 1, 1); cx.fillStyle = 'rgba(255,190,240,.9)'; cx.beginPath(); cx.moveTo(-16, -14); cx.quadraticCurveTo(18, 0, -16, 14); cx.quadraticCurveTo(4, 0, -16, -14); cx.fill(); cx.restore(); for (let i = 0; i < 2; i++) { cx.fillStyle = '#ffc8e8'; cx.fillRect(x - Math.sign(sh.vx) * (20 + i * 10), y + rnd(-6, 6), 4, 4); } }
        else if (sh.kind === 'drop') { cx.fillStyle = 'rgba(150,190,255,.95)'; cx.beginPath(); cx.arc(x, y, 9, 0, TAU); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.6)'; cx.beginPath(); cx.arc(x - 3, y - 3, 3, 0, TAU); cx.fill(); }
        else if (sh.kind === 'splash') { cx.strokeStyle = 'rgba(170,210,255,.85)'; cx.lineWidth = 2; cx.beginPath(); for (let i = -2; i <= 2; i++) { cx.moveTo(x + i * 6, y); cx.lineTo(x + i * 9, y - 12 - (2 - Math.abs(i)) * 6 * (sh.life / 26)); } cx.stroke(); }
        else if (sh.kind === 'surge') {   // 濁流：前が巻き込む大きな波
          const d = Math.sign(sh.vx) || 1, Hh = sh.h, fx = x + d * sh.w, g = cx.createLinearGradient(0, y - Hh * 1.1, 0, y); g.addColorStop(0, 'rgba(110,130,235,.92)'); g.addColorStop(.4, 'rgba(56,64,178,.92)'); g.addColorStop(1, 'rgba(26,20,96,.9)');
          cx.fillStyle = g; cx.beginPath(); cx.moveTo(x - d * 130, y); cx.quadraticCurveTo(x - d * 70, y - Hh * .45, x - d * 12, y - Hh * .95); cx.quadraticCurveTo(fx + d * 18, y - Hh * 1.12, fx + d * 6, y - Hh * .55); cx.quadraticCurveTo(fx - d * 10, y - Hh * .42, fx - d * 2, y - Hh * .28); cx.lineTo(fx + d * 8, y); cx.closePath(); cx.fill();
          cx.strokeStyle = 'rgba(240,244,255,.95)'; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(x - d * 70, y - Hh * .45); cx.quadraticCurveTo(x - d * 30, y - Hh * .85, x - d * 12, y - Hh * .95); cx.quadraticCurveTo(fx + d * 18, y - Hh * 1.12, fx + d * 6, y - Hh * .55); cx.stroke();
          cx.fillStyle = 'rgba(235,240,255,.9)'; for (let i = 0; i < 10; i++) cx.fillRect(fx + d * (4 + ((i * 13 + sh.life * 3) % 26)), y - Hh * (.3 + ((i * 17) % 70) / 100) - (sh.life * (i + 1)) % 9, 3, 3);   // しぶき
        }
        else if (sh.kind === 'flood') { if (ART.haisui_water) { if (sh.level > 1) drawWaterBody(wx => (wx < sh.x0 || wx > sh.x1 ? null : sh.y + sh.level * smooth(Math.min((wx - sh.x0) / 40, (sh.x1 - wx) / 40))), sy(sh.y - 4), .8); } else drawWater(sx(sh.x0), sx(sh.x1), sh.y, sh.level, 4); }   // 大波：部屋の水位（床の上だけ。端は ゆるやかに）
        else if (sh.kind === 'bolt') {
          if (sh.f <= sh.tele) { cx.fillStyle = `rgba(255,90,120,${.25 + .25 * Math.sin(sh.f * .8)})`; cx.fillRect(x - sh.w, 0, sh.w * 2, y); cx.fillStyle = '#ff5a78'; cx.fillRect(x - sh.w, y - 4, sh.w * 2, 4); }   // 予兆：落ちる所が赤く光る
          else { cx.fillStyle = 'rgba(240,210,255,.95)'; cx.beginPath(); let px = x; cx.moveTo(px, 0); for (let yy = 0; yy < y; yy += 30) { px = x + rnd(-sh.w * .7, sh.w * .7); cx.lineTo(px, yy); } cx.lineTo(x, y); cx.lineTo(x + 6, y); cx.lineTo(px + 6, 0); cx.closePath(); cx.fill(); cx.fillStyle = 'rgba(200,140,255,.3)'; cx.fillRect(x - sh.w * 2, 0, sh.w * 4, y); }
        }
      }
      const e = boss, x = sx(e.x), y = sy(e.y), tele = BZ.telegraph(e), a = e.dead ? Math.max(0, 1 - Math.max(0, e.deadF - 50) / 30) : 1, fl = e.hitT > 6;
      cx.fillStyle = 'rgba(0,0,0,.4)'; cx.beginPath(); cx.ellipse(x, y + 1, 44, 5, 0, 0, TAU); cx.fill();
      const SP = BSPR[e.id];
      if (SP) {
        const r = SP.F[BZ.frame(e)] || SP.F['0_0'], k = BZ.spec(e).scale || 1;
        const blit = (ox, al) => { cx.globalAlpha = al; cx.save(); cx.translate(x + ox, y); cx.scale(-(e.face || -1) * k, k); cx.drawImage(SP.img, r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]); cx.restore(); };
        if (e.state === 'dash' || e.state === 'rush' || e.state === 'thrust') { blit(-e.vx * 6, a * .18); blit(-e.vx * 3, a * .32); }   // 残像
        if (e.weakT > 0 && !e.dead) blit(Math.sin(t * 80) * 4, a); else blit(0, a);   // 弱点でよろける間は震える
        if (e.weakT > 0 && !e.dead && Math.sin(t * 30) > 0) { cx.globalCompositeOperation = 'lighter'; blit(0, .35); cx.globalCompositeOperation = 'source-over'; }
        if (fl) { cx.globalCompositeOperation = 'lighter'; blit(0, .45); cx.globalCompositeOperation = 'source-over'; }
        cx.globalAlpha = 1;
      } else {
        cx.globalAlpha = a; cx.fillStyle = fl ? '#ffffff' : tele ? '#a04ad0' : '#5a3a8a'; cx.fillRect(x - 30, y - 112, 60, 112); cx.fillStyle = '#e8b830'; cx.fillRect(x - 30, y - 70, 60, 8); cx.fillStyle = '#ff60d0'; cx.fillRect(x + e.face * 10 - 6, y - 96, 12, 6); cx.globalAlpha = 1;
      }
      if (e.state === 'guard' && !SP) { cx.strokeStyle = 'rgba(220,150,255,.8)'; cx.lineWidth = 3; cx.beginPath(); cx.arc(x + e.face * 40, y - 60, 40, 0, TAU); cx.stroke(); }
      if (tele && !e.dead && e.state !== 'guard') { cx.fillStyle = `rgba(230,170,255,${.15 + .15 * Math.sin(t * 30)})`; cx.beginPath(); cx.ellipse(x, y - 60, 60, 70, 0, 0, TAU); cx.fill(); }
    }
    // 振りの軌跡（当たる間だけ）
    // 飛ぶ斬撃（溜め 2 段）：前へ進む金色の三日月
    function drawWaves() {
      if (!C) return;
      for (const sh of C.shots) { const x = sx(sh.x), y = sy(sh.y + RunnerCombat.CHARGE.wave.h / 2), d = Math.sign(sh.vx) || 1;
        cx.save(); cx.translate(x, y); cx.scale(d, 1); cx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) { cx.globalAlpha = .9 - i * .28; cx.fillStyle = i ? '#ffb040' : '#fff6c0'; cx.beginPath(); cx.moveTo(-10 - i * 10, -22); cx.quadraticCurveTo(22 - i * 10, 0, -10 - i * 10, 22); cx.quadraticCurveTo(6 - i * 10, 0, -10 - i * 10, -22); cx.fill(); }
        cx.restore(); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; }
    }
    function drawSlash() {
      drawWaves();
      { const lv = C && B && phase === 'play' ? C.chargeLv(B) : 0; if (lv) { const x = sx(B.x), y = sy(B.y + 30), p = .5 + .5 * Math.sin(t * (lv > 1 ? 30 : 18)); cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = lv > 1 ? `rgba(255,224,112,${.35 + p * .45})` : `rgba(122,255,240,${.3 + p * .4})`; cx.lineWidth = 5; cx.beginPath(); cx.ellipse(x, y, 26 + p * 4, 38 + p * 4, 0, 0, TAU); cx.stroke(); cx.lineWidth = 2; cx.beginPath(); cx.ellipse(x, y, 34 - p * 6, 46 - p * 6, 0, 0, TAU); cx.stroke(); cx.fillStyle = lv > 1 ? 'rgba(255,224,112,.12)' : 'rgba(122,255,240,.1)'; cx.fill(); cx.globalCompositeOperation = 'source-over'; } }   // 溜めの光（1 段 水色・2 段 金色）
      const hb = C && C.hitbox(B); if (!hb) return;
      if (SPR) cx.globalAlpha = .45;
      const x0 = sx(hb.x0), x1 = sx(hb.x1), y0 = sy(hb.y1), y1 = sy(hb.y0), cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2, f = B.face;
      if (hb.id === 'charge' || hb.id === 'charge_air') { cx.globalAlpha = 1; cx.strokeStyle = B.atk && B.atk.lv > 1 ? 'rgba(255,224,112,.95)' : 'rgba(122,255,240,.95)'; cx.lineWidth = 7; cx.lineCap = 'round'; cx.beginPath(); cx.ellipse(cxm - f * 12, cym, (x1 - x0) / 2, (y1 - y0) / 2, 0, f > 0 ? -2.1 : Math.PI - .6, f > 0 ? .6 : Math.PI + 2.1); cx.stroke(); cx.strokeStyle = 'rgba(255,255,255,.8)'; cx.lineWidth = 2.5; cx.stroke(); cx.lineCap = 'butt'; return; }
      if (hb.id === 'kazeha') {   // 風刃：前へ流れる 3 本の風の弧
        cx.globalAlpha = 1; cx.lineCap = 'round';
        for (let i = 0; i < 3; i++) { const k = (t * 9 + i / 3) % 1; cx.strokeStyle = `rgba(255,150,235,${.85 - k * .6})`; cx.lineWidth = 4 - i; cx.beginPath(); cx.ellipse(cxm - f * (18 - k * 30), cym + (i - 1) * 10, (x1 - x0) * (.32 + k * .2), (y1 - y0) * .32, 0, f > 0 ? -1.2 : Math.PI - 1.2, f > 0 ? 1.2 : Math.PI + 1.2); cx.stroke(); }
        cx.lineCap = 'butt'; return;
      }
      cx.strokeStyle = hb.id === 'slash3' ? 'rgba(232,184,48,.9)' : 'rgba(0,232,200,.85)'; cx.lineWidth = hb.id === 'slash3' ? 5 : 3.5; cx.lineCap = 'round';
      cx.beginPath();
      if (hb.id === 'slash2') cx.ellipse(cxm - f * 10, cym, (x1 - x0) / 2, (y1 - y0) / 2, 0, f > 0 ? -1.4 : Math.PI - 1.7, f > 0 ? 1.7 : Math.PI + 1.4);
      else cx.ellipse(cxm - f * 10, cym, (x1 - x0) / 2, (y1 - y0) / 2, 0, f > 0 ? -1.9 : Math.PI - .4, f > 0 ? .4 : Math.PI + 1.9);
      cx.stroke(); cx.lineCap = 'butt'; cx.globalAlpha = 1;
    }
    // 状態 → ドット絵のコマ（行_列）。行：0 立つ・1 走る・2 ジャンプ・3 ダッシュとスライド・4 拳と構え・5 傘で斬る・6 傘を開く・7 やられ
    const ATK_SPR = { rising: ['4_1', '4_2', '4_3'], slash1: ['5_1', '5_2', '5_0'], slash2: ['5_4', '5_5', '5_7'], slash3: ['4_3', '5_6', '4_7'], air: ['2_3', '5_6', '2_4'], raitotsu: ['3_2', '5_6', '3_7'], mizukiri: ['3_4', '3_5', '3_5'], kazeha: ['3_2', '5_6', '5_6'], charge: ['4_3', '5_6', '4_7'], charge_air: ['2_3', '5_6', '2_4'] };
    function spriteKey() {
      const st = B.state, f = B.f, cyc = (keys, fps) => keys[Math.floor(t * fps) % keys.length];
      if (phase === 'over') return '7_4';
      if (phase === 'intro' || phase === 'clear') return cyc(['0_0', '0_1', '0_2', '0_3', '0_4', '0_5', '0_6', '0_7'], 8);
      if (B.atk) { const m = RunnerCombat.MOVES[B.atk.id], ks = ATK_SPR[B.atk.id] || ATK_SPR.slash1, a = B.atk.f; return a <= m.startup ? ks[0] : a <= m.startup + m.active ? ks[1] : ks[2]; }
      if (st === 'hurt') return f < 8 ? '7_0' : '7_1';
      if (st === 'slide') return f < 4 ? '3_4' : '3_5';
      if (st === 'dash') return ['3_1', '3_2', '3_3'][Math.floor(f / 4) % 3];
      if (st === 'air_dash') return f < 4 ? '3_1' : '3_2';
      if (st === 'dash_end') return '3_7';
      if (st === 'wall_slide') return '4_6';
      if (st === 'wall_kick') return f < 5 ? '4_6' : '2_2';
      if (st === 'jump') return f < 5 ? '2_1' : B.vy > 5 ? '2_2' : '2_3';
      if (st === 'fall') return B.vy > -4 ? '2_3' : B.vy > -9 ? '2_4' : '2_5';
      if (st === 'land') return '2_6';
      if (st === 'walk' || st === 'walk_start') return '1_' + (Math.floor(Math.abs(B.x) / 16) % 8);   // 進んだ距離でコマを送る（足が滑らない）
      return cyc(['0_0', '0_1', '0_2', '0_3', '0_4', '0_5', '0_6', '0_7'], 7);
    }
    const SPR_SCALE = .74;                                            // 立った姿で 約 70px（当たりの高さ 48px より少し大きく見せる）
    function drawSprite(x, y, alpha) {
      const k = spriteKey(), r = SPR.F[k] || SPR.F['0_0'], f = B.face || 1, s2 = SPR_SCALE;
      cx.globalAlpha = alpha; cx.save(); cx.translate(x, y); cx.scale(f * s2, s2);
      cx.drawImage(SPR.img, r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]);
      cx.restore(); cx.globalAlpha = 1;
    }
    function drawPlayer() {
      if (phase === 'ready') {   // READY：空から光の柱が降りて、だんのうらが現れる
        const k = Math.min(1, phaseT / .7), x = sx(B.x), yb = sy(B.y), y = -20 + (yb + 20) * k;
        cx.globalCompositeOperation = 'lighter'; cx.fillStyle = 'rgba(0,232,200,.55)'; cx.fillRect(x - 5, y - 70, 10, 70); cx.fillStyle = 'rgba(220,255,250,.9)'; cx.fillRect(x - 2, y - 70, 4, 70); cx.globalCompositeOperation = 'source-over';
        if (phaseT < .7) return;
        cx.globalAlpha = Math.min(1, (phaseT - .7) / .4); if (Math.random() < .7) for (let i = 0; i < 2; i++) emit(B.x + rnd(-14, 14), B.y + rnd(0, 60), 0, rnd(40, 120), .3, '#7afff0', 2, 0);
      }
      if (SPR) {
        let alpha = 1; if (B.invul > 0 && B.state !== 'hurt') alpha = (Math.floor(B.invul / 4) % 2) ? .35 : 1;
        const x = sx(B.x), y = sy(B.y);
        cx.fillStyle = 'rgba(0,0,0,.45)'; cx.beginPath(); cx.ellipse(x, y + 1, 14, 2.5, 0, 0, TAU); cx.fill();
        drawSprite(x, y, alpha); return;
      }
      setPose(); ph += Math.abs(B.vx) * .2;
      let alpha = 1; if (B.invul > 0) alpha = (Math.floor(B.invul / 4) % 2) ? .35 : 1;
      const x = sx(B.x), y = sy(B.y);
      cx.fillStyle = 'rgba(0,0,0,.45)'; cx.beginPath(); cx.ellipse(x, y + 1, 12, 2.5, 0, 0, TAU); cx.fill();
      cx.globalAlpha = alpha; cx.save(); cx.translate(x, y); cx.scale(1.12 * B.face, 1.12);
      drawFigure(PAL_R, 1.3, -1); drawFigure(PAL_N, 0, 0);
      cx.restore(); cx.globalAlpha = 1;
    }
    // 家（隠しボスの部屋）：雨の窓・布団の子ども・やかん
    function drawHome() {
      const g = cx.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, '#2a1e2a'); g.addColorStop(1, '#3e2c30'); cx.fillStyle = g; cx.fillRect(0, 0, VW, VH);
      cx.fillStyle = 'rgba(255,220,160,.06)'; for (let i = 0; i < 20; i++) cx.fillRect(sx(i * 60), 0, 2, VH);   // 壁紙の筋
      const RW = CZ ? CZ.W * 40 : 1040, wx = sx(RW / 2 - 100), wy = sy(9 * 40);   // 窓（外は雨）
      cx.fillStyle = '#5a4030'; cx.fillRect(wx - 6, wy - 6, 212, 132); cx.fillStyle = '#141a30'; cx.fillRect(wx, wy, 200, 120);
      cx.strokeStyle = 'rgba(170,190,255,.45)'; cx.lineWidth = 1; cx.beginPath(); for (let i = 0; i < 26; i++) { const rx0 = wx + ((i * 37 + t * 220) % 200), ry0 = wy + ((i * 53 + t * 380) % 110); cx.moveTo(rx0, ry0); cx.lineTo(rx0 - 3, ry0 + 9); } cx.stroke();
      cx.fillStyle = '#5a4030'; cx.fillRect(wx + 97, wy, 6, 120); cx.fillRect(wx, wy + 57, 200, 6);
      cx.fillStyle = 'rgba(200,120,140,.55)'; cx.fillRect(wx - 30, wy - 10, 30, 150); cx.fillRect(wx + 200, wy - 10, 30, 150);   // カーテン
      // 布団と子ども（奥の左）
      const fx = sx(1.2 * 40), fy = sy(2 * 40);
      cx.fillStyle = '#e8e0f0'; cx.fillRect(fx, fy - 16, 120, 16); cx.fillStyle = '#c86a9a'; cx.fillRect(fx + 28, fy - 26, 92, 14);
      cx.fillStyle = '#fff'; cx.fillRect(fx + 4, fy - 24, 24, 10); cx.fillStyle = '#f0d4c4'; cx.beginPath(); cx.arc(fx + 18, fy - 26, 8, 0, TAU); cx.fill();
      cx.fillStyle = '#3d2a20'; cx.beginPath(); cx.arc(fx + 18, fy - 29, 8, Math.PI * 1.05, Math.PI * 1.95); cx.fill();
      cx.strokeStyle = '#3d2a20'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(fx + 13, fy - 25); cx.lineTo(fx + 16, fy - 25); cx.moveTo(fx + 20, fy - 25); cx.lineTo(fx + 23, fy - 25); cx.stroke();
      if (CZ && !cboss.dead) { cx.fillStyle = '#aee0ff'; cx.fillRect(fx + 13, fy - 33, 10, 5); }   // 冷却シート
      // ちゃぶ台とやかん（奥の右）
      const tx = sx(RW - 2.6 * 40), ty = sy(2 * 40);
      cx.fillStyle = '#5a3a26'; cx.fillRect(tx - 40, ty - 22, 80, 6); cx.fillRect(tx - 34, ty - 16, 5, 16); cx.fillRect(tx + 29, ty - 16, 5, 16);
      cx.fillStyle = '#a8a8b8'; cx.beginPath(); cx.ellipse(tx, ty - 32, 12, 10, 0, 0, TAU); cx.fill(); cx.fillRect(tx + 10, ty - 36, 10, 3);
      if (Math.sin(t * 3) > 0) { cx.fillStyle = 'rgba(255,255,255,.25)'; cx.beginPath(); cx.arc(tx + 22, ty - 46 - (t * 20) % 14, 4, 0, TAU); cx.fill(); }
    }
    // 風邪菌：利用者のドット絵（assets/runner/kazekin.webp。左向き）。霧（エアロ）・菌弾・雑魚ウイルス。第 2 形態は大きく。読めない時は形だけの代わり
    function drawCold() {
      if (!CZ) return;
      for (const m of CZ.mists) { const x = sx(m.x), y = sy(m.y), r = m.r * Math.min(1, m.f / 20, m.life / 30); cx.fillStyle = 'rgba(240,140,220,.22)'; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + m.f * .03; cx.beginPath(); cx.arc(x + Math.cos(a) * r * .45, y + Math.sin(a) * r * .3, r * .6, 0, TAU); cx.fill(); } }
      const SP = BSPR.kazekin;
      if (SP) {
        const blit = (key, x, y, k, face, al) => { const r = SP.F[key]; if (!r) return; cx.globalAlpha = al; cx.save(); cx.translate(x, y); cx.scale(-(face || -1) * k, k); cx.drawImage(SP.img, r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]); cx.restore(); cx.globalAlpha = 1; };
        for (const sh of CZ.shots) if (!(sh.wait > 0)) blit(CZ.shotFrame(sh), sx(sh.x), sy(sh.y) + 9, .38, 1, 1);
        for (const m of CZ.minis) blit(CZ.miniFrame(m), sx(m.x), sy(m.y), .42, m.vx > 0 ? 1 : -1, m.dead ? Math.max(0, 1 - m.deadF / 24) : 1);
        const e = cboss, R = CZ.radius(e), k = .8 * (e.form === 2 ? 1.25 : 1) * (e.state === 'form2' ? 1 + Math.sin(e.f * .8) * .06 : 1), a = e.dead ? Math.max(0, 1 - e.deadF / 60) : 1;
        if (e.dead) { for (let i = 0; i < 3; i++) emit(e.x + rnd(-R, R), e.y + rnd(-R, R), rnd(-60, 60), rnd(-20, 80), .5, i % 2 ? '#d070ff' : '#ff9ae0', 2.4, -40); }   // ウイルス粒子となって霧のように消える
        blit(e.dead ? '0_0' : CZ.frame(e), sx(e.x), sy(e.y - R * 1.15), k, e.face, a);
        if (e.hitT > 4 && !e.dead) { cx.globalCompositeOperation = 'lighter'; blit(CZ.frame(e), sx(e.x), sy(e.y - R * 1.15), k, e.face, .45); cx.globalCompositeOperation = 'source-over'; }
        return;
      }
      for (const sh of CZ.shots) { const x = sx(sh.x), y = sy(sh.y); cx.fillStyle = 'rgba(170,230,110,.85)'; cx.beginPath(); cx.arc(x, y, sh.r, 0, TAU); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.5)'; cx.beginPath(); cx.arc(x - 2, y - 2, 2, 0, TAU); cx.fill(); }
      for (const m of CZ.minis) {
        const x = sx(m.x), y = sy(m.y), a = m.dead ? Math.max(0, 1 - m.deadF / 20) : 1; cx.globalAlpha = a;
        cx.fillStyle = '#7ac040'; cx.beginPath(); for (let i = 0; i < 10; i++) { const an = i / 10 * TAU, rr = i % 2 ? 7 : 11; cx.lineTo(x + Math.cos(an) * rr, y - 9 + Math.sin(an) * rr); } cx.closePath(); cx.fill();
        cx.fillStyle = '#1a2a10'; cx.fillRect(x - 4, y - 11, 2, 3); cx.fillRect(x + 2, y - 11, 2, 3); cx.globalAlpha = 1;
      }
      const e = cboss, x = sx(e.x), y = sy(e.y), tele = CZ.telegraph(e), fl = e.hitT > 4, a = e.dead ? Math.max(0, 1 - e.deadF / 60) : 1, R = RunnerCold.COLD.r;
      cx.globalAlpha = a; cx.save(); cx.translate(x, y); const sq = tele ? 1 + Math.sin(e.f * .7) * .08 : 1; cx.scale(sq, 1 / sq); if (e.dead) cx.rotate(e.deadF * .08);
      cx.fillStyle = fl ? '#ffffff' : e.state === 'rush' ? '#a0d040' : '#6ab030'; cx.beginPath();
      for (let i = 0; i < 24; i++) { const an = i / 24 * TAU + e.f * .01, rr = i % 2 ? R * .82 : R * 1.12; cx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); } cx.closePath(); cx.fill();
      cx.fillStyle = fl ? '#ffffff' : '#8ad050'; cx.beginPath(); cx.arc(0, 0, R * .72, 0, TAU); cx.fill();
      const f = e.face; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(f * 6 - 9, -6, 7, 0, TAU); cx.arc(f * 6 + 9, -6, 7, 0, TAU); cx.fill();
      cx.fillStyle = '#1a2a10'; cx.beginPath(); cx.arc(f * 8 - 9, -5, 3, 0, TAU); cx.arc(f * 8 + 9, -5, 3, 0, TAU); cx.fill();
      if (tele) { cx.fillStyle = 'rgba(255,90,110,.8)'; cx.beginPath(); cx.arc(f * 6 - 16, 8, 6, 0, TAU); cx.arc(f * 6 + 16, 8, 6, 0, TAU); cx.fill(); cx.fillStyle = '#3a1a10'; cx.beginPath(); cx.ellipse(f * 6, 12, 5, 7, 0, 0, TAU); cx.fill(); }
      else { cx.strokeStyle = '#1a2a10'; cx.lineWidth = 2; cx.beginPath(); cx.arc(f * 6, 8, 7, .2, Math.PI - .2); cx.stroke(); }
      cx.restore(); cx.globalAlpha = 1;
    }
    function drawStory() {
      cx.fillStyle = 'rgba(5,4,14,.9)'; cx.fillRect(0, 0, VW, VH); const L = story.lines[Math.min(story.i, story.lines.length - 1)], bw = Math.min(560, VW - 32), bx = (VW - bw) / 2, by = VH - 190;
      cx.fillStyle = 'rgba(255,255,255,.06)'; cx.fillRect(bx, by, bw, 110); cx.strokeStyle = 'rgba(222,204,248,.4)'; cx.lineWidth = 2; cx.strokeRect(bx, by, bw, 110);
      cx.textAlign = 'left'; if (L.who) { cx.fillStyle = '#00e8c8'; cx.font = 'bold 14px sans-serif'; cx.fillText(L.who, bx + 16, by + 26); }
      cx.fillStyle = L.who ? '#ffffff' : 'rgba(222,204,248,.8)'; cx.font = '16px sans-serif';
      const words = [...L.txt], maxW = bw - 32; let line = '', ly = by + (L.who ? 56 : 44); for (const ch of words) { if (cx.measureText(line + ch).width > maxW) { cx.fillText(line, bx + 16, ly); line = ''; ly += 24; } line += ch; } cx.fillText(line, bx + 16, ly);
      if (Math.sin(t * 6) > -.3) { cx.textAlign = 'right'; cx.fillStyle = '#e8b830'; cx.font = '12px sans-serif'; cx.fillText('▼ ' + (showTouch ? 'タップ' : 'Z・Enter'), bx + bw - 12, by + 100); }
    }
    function drawWarning() {
      cx.fillStyle = `rgba(80,0,10,${.55 + Math.sin(t * 10) * .15})`; cx.fillRect(0, 0, VW, VH);
      const y = VH / 2; cx.fillStyle = '#ff2a40'; cx.fillRect(0, y - 70, VW, 10); cx.fillRect(0, y + 60, VW, 10);
      cx.fillStyle = 'rgba(0,0,0,.6)'; cx.fillRect(0, y - 60, VW, 120);
      if (Math.sin(t * 9) > -.5) { cx.textAlign = 'center'; cx.fillStyle = '#ff4a5a'; cx.font = 'bold 48px sans-serif'; cx.fillText('WARNING', VW / 2, y + 4); }
      cx.fillStyle = '#ffd0d8'; cx.font = 'bold 18px sans-serif'; cx.textAlign = 'center'; cx.fillText('風邪菌襲来！', VW / 2, y + 40);
    }
    // READY・ボスの登場（WARNING → 名前と体力の帯）・デモの印
    function drawIntro() {
      if (phase === 'ready' && Math.floor(phaseT * 6) % 2 === 0) { cx.textAlign = 'center'; cx.font = 'bold 34px sans-serif'; cx.fillStyle = 'rgba(5,4,14,.6)'; cx.fillText('READY', VW / 2 + 2, VH * .42 + 2); cx.fillStyle = '#7afff0'; cx.fillText('READY', VW / 2, VH * .42); }
      if (bossIntro > 0 && phase === 'play') {
        const f = BOSS_INTRO_F - bossIntro;
        if (f < BOSS_INTRO_F * .55) { const a = .75 + .25 * Math.sin(f * .35), y = VH * .38; cx.fillStyle = `rgba(200,20,50,${.35 * a})`; cx.fillRect(0, y - 34, VW, 68); cx.fillStyle = `rgba(255,60,90,${a})`; cx.fillRect(0, y - 34, VW, 4); cx.fillRect(0, y + 30, VW, 4);
          cx.textAlign = 'center'; cx.font = 'bold 36px sans-serif'; cx.fillStyle = `rgba(255,220,230,${a})`; cx.fillText('WARNING', VW / 2, y + 13); }
        else { const k = Math.min(1, (f - BOSS_INTRO_F * .55) / 20), d = bossDef(); cx.globalAlpha = k; cx.fillStyle = 'rgba(5,4,14,.75)'; cx.fillRect(0, VH * .34, VW, 64); cx.textAlign = 'center'; cx.fillStyle = '#ffffff'; cx.font = 'bold 26px sans-serif'; cx.fillText(d ? d.name : '', VW / 2, VH * .34 + 30); cx.fillStyle = '#ffd070'; cx.font = 'bold 13px sans-serif'; cx.fillText(d ? d.kana || '' : '', VW / 2, VH * .34 + 52); cx.globalAlpha = 1; }
      }
      if (demo) { cx.textAlign = 'center'; cx.font = 'bold 16px sans-serif'; if (Math.floor(t * 2) % 2 === 0) { cx.fillStyle = '#ffe070'; cx.fillText(demo.own ? 'リプレイ（前回のクリア）' : 'デモ', VW / 2, VH - 40); } cx.fillStyle = 'rgba(232,220,255,.8)'; cx.font = '12px sans-serif'; cx.fillText((showTouch ? 'タップ' : '何かキーを押す') + 'と もどる', VW / 2, VH - 20); }
    }
    function drawBossBar() {
      if (CZ && cboss && phase === 'play') { const w = Math.min(320, VW - 40), x = (VW - w) / 2, y = 48; cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(x - 4, y - 16, w + 8, 30); cx.fillStyle = '#deccf8'; cx.font = '11px sans-serif'; cx.textAlign = 'left'; cx.fillText(RunnerBosses.BOSSES.find(b => b.id === 'cold').name, x, y - 4); cx.fillStyle = 'rgba(255,255,255,.15)'; cx.fillRect(x, y, w, 7); cx.fillStyle = '#8ad050'; cx.fillRect(x, y, w * cboss.hp / cboss.hpMax, 7); return; }
      if (!boss || !arenaOn) return; const w = Math.min(320, VW - 40), x = (VW - w) / 2, y = 48;
      const fill = bossIntro > 0 ? Math.max(0, Math.min(1, (BOSS_INTRO_F * .45 - bossIntro) / (BOSS_INTRO_F * .4))) : boss.hp / boss.hpMax;   // 登場の後半で体力の帯が満ちる
      cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(x - 4, y - 16, w + 8, 30); cx.fillStyle = '#deccf8'; cx.font = '11px sans-serif'; cx.textAlign = 'left'; cx.fillText(bossDef().name, x, y - 4);
      cx.fillStyle = 'rgba(255,255,255,.15)'; cx.fillRect(x, y, w, 7); cx.fillStyle = '#ff6a8a'; cx.fillRect(x, y, w * fill, 7); if (bossIntro > 0) for (let i = 0; i < 40; i++) { cx.fillStyle = 'rgba(5,4,14,.6)'; cx.fillRect(x + (i + 1) * w / 40 - 1, y, 1, 7); }
    }
    // ボス選択画面（利用者の絵「BOSS SELECT」）：背景・カードの中身・CLEAR／SECRET の札は絵。枠・選んでいる光・▼・下の帯の名前と面はコードで描く
    const ELEM = { kazegiri: ['風', '#ff7ae0'], dakuryu: ['水', '#7ac8ff'], raikaku: ['雷', '#ffd84a'], cold: ['菌', '#e070ff'] };
    function drawSelect() {
      if (SEL) { drawSelectArt(); return; }
      drawSelectPlain();
    }
    function drawSelectArt() {
      const L = selList(), n = L.length, IW = SEL.W, IH = SEL.H, k = Math.min(VW / IW, (VH - 20) / IH), ox = (VW - IW * k) / 2, oy = Math.max(10, (VH - IH * k) / 2);
      cx.fillStyle = '#07051a'; cx.fillRect(0, 0, VW, VH);
      cx.save(); cx.translate(ox, oy); cx.scale(k, k); cx.drawImage(SEL.bg, 0, 0);
      const rr = (x, y, w, h, r) => { cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); };
      const cw = 374, ch = 612, top = 138, gap = n > 3 ? 18 : 60, x0 = IW / 2 - (n * cw + (n - 1) * gap) / 2; selRects = [];
      L.forEach((d, i) => {
        const x = x0 + i * (cw + gap), on = i === selIdx, beat = (REC.beaten || []).includes(d.id), a = SEL.F[d.id === 'cold' ? 'kazekin' : d.id];
        selRects.push({ x0: ox + x * k, x1: ox + (x + cw) * k, y0: oy + top * k, y1: oy + (top + ch) * k });
        cx.fillStyle = '#160e30'; rr(x, top, cw, ch, 16); cx.fill();
        if (a) cx.drawImage(SEL.img, a[0], a[1], a[2], a[3], x + 14, top + 66, cw - 28, 530);
        if (!on) { cx.fillStyle = 'rgba(10,6,28,.38)'; cx.fillRect(x + 14, top + 66, cw - 28, 530); }
        if (on) { cx.shadowColor = '#ff40e0'; cx.shadowBlur = 34 + Math.sin(t * 5) * 8; }
        cx.lineWidth = on ? 8 : 5; cx.strokeStyle = on ? '#ff7af2' : '#5e4c9a'; rr(x, top, cw, ch, 16); cx.stroke(); cx.shadowBlur = 0;
        if (on) {   // 角の かぎ と ▼
          cx.strokeStyle = '#ffffff'; cx.lineWidth = 5; const m = 18, L2 = 34;
          for (const [px, py, sx2, sy2] of [[x + m, top + m, 1, 1], [x + cw - m, top + m, -1, 1], [x + m, top + ch - m, 1, -1], [x + cw - m, top + ch - m, -1, -1]]) { cx.beginPath(); cx.moveTo(px + sx2 * L2, py); cx.lineTo(px, py); cx.lineTo(px, py + sy2 * L2); cx.stroke(); }
          const by = top - 46 + Math.sin(t * 6) * 6; cx.fillStyle = '#ffffff'; cx.strokeStyle = '#ff7af2'; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(x + cw / 2 - 34, by); cx.lineTo(x + cw / 2 + 34, by); cx.lineTo(x + cw / 2, by + 34); cx.closePath(); cx.stroke(); cx.fill();
        }
        const badge = d.id === 'cold' ? SEL.F.secret : beat ? SEL.F.clear : null;
        if (badge) { const bw = Math.min(cw - 30, badge[2]), bh = badge[3] * bw / badge[2]; cx.drawImage(SEL.img, badge[0], badge[1], badge[2], badge[3], x + (cw - bw) / 2, top + 10, bw, bh); }
        else { cx.fillStyle = 'rgba(222,204,248,.55)'; cx.font = 'bold 26px sans-serif'; cx.textAlign = 'center'; cx.fillText(d.order ? 'BOSS ' + d.order : '', x + cw / 2, top + 46); }
      });
      // 下の帯：選んでいるボスの名前と面
      const d = L[selIdx] || L[0], el = ELEM[d.id] || ['？', '#ffffff'], st = d.id === 'cold' ? '家（看病のあと）' : stageOf(d).name;
      cx.fillStyle = el[1]; cx.beginPath(); cx.arc(318, 840, 26, 0, TAU); cx.fill(); cx.fillStyle = '#1a0e34'; cx.font = 'bold 32px sans-serif'; cx.textAlign = 'center'; cx.fillText(el[0], 318, 852);
      cx.textAlign = 'left'; cx.fillStyle = '#ffffff'; let z = 58; do { cx.font = 'bold ' + z + 'px sans-serif'; } while (cx.measureText(d.name).width > 290 && --z > 20); cx.fillText(d.name, 360, 840 + z * .36);
      cx.fillStyle = '#ffe070'; z = 36; do { cx.font = 'bold ' + z + 'px sans-serif'; } while (cx.measureText(st).width > 330 && --z > 14); cx.fillText(st, 758, 840 + z * .36);
      if (showTouch) { cx.fillStyle = 'rgba(7,5,26,.85)'; cx.fillRect(1140, 806, 500, 70); cx.fillStyle = '#ffffff'; cx.font = 'bold 25px sans-serif'; cx.textAlign = 'center'; cx.fillText('カードをタップで選ぶ／もう一度で 行く', 1385, 850); }
      const mv = d.teaches && RunnerCombat.MOVES[d.teaches], beat = (REC.beaten || []).includes(d.id);
      { const wk = weakText(d), line = (d.id === 'cold' ? (coldRec().wins ? `追い払った ${coldRec().wins} 回` : 'まだ追い払えていない') : beat ? '倒した ── 覚えた技：' + (mv ? mv.name : '') : '倒すと 技を覚える（技は まだ仮です）') + (wk ? '　／　' + wk : '');
        cx.fillStyle = 'rgba(7,5,26,.7)'; cx.fillRect(IW / 2 - 400, 757, 800, 34); cx.fillStyle = 'rgba(232,220,255,.95)'; let z2 = 24; do { cx.font = 'bold ' + z2 + 'px sans-serif'; } while (cx.measureText(line).width > 780 && --z2 > 12); cx.textAlign = 'center'; cx.fillText(line, IW / 2, 782); }
      cx.restore();
    }
    function drawSelectPlain() {
      cx.fillStyle = 'rgba(5,4,14,.86)'; cx.fillRect(0, 0, VW, VH); cx.textAlign = 'center';
      cx.fillStyle = '#00e8c8'; cx.font = 'bold 20px sans-serif'; cx.fillText('どこへ行く？（試作）', VW / 2, 90);
      const L = selList(), gap = L.length > 3 ? 8 : 18, cw = Math.min(170, (VW - 24 - gap * (L.length - 1)) / L.length), x0 = VW / 2 - (L.length * cw + (L.length - 1) * gap) / 2;
      selRects = L.map((d, i) => ({ x0: x0 + i * (cw + gap), x1: x0 + i * (cw + gap) + cw, y0: 140, y1: 350 }));
      const thumb = (id, x, y, dim) => { const SP = BSPR[id]; if (!SP) return false; const r = SP.F['0_0'], k = Math.min(1.1, (cw - 14) / r[2], 96 / r[3]); cx.save(); cx.translate(x + cw / 2, y + 128); cx.scale(-k, k); if (dim) cx.globalAlpha = .55; cx.drawImage(SP.img, r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]); cx.restore(); cx.globalAlpha = 1; return true; };
      const fit = (txt, w, px, bold) => { let z = px; do { cx.font = (bold ? 'bold ' : '') + z + 'px sans-serif'; } while (cx.measureText(txt).width > w && --z > 7); };
      L.forEach((d, i) => {
        const x = x0 + i * (cw + gap), y = 140, on = i === selIdx;
        if (d.id === 'cold') { const R = coldRec(); cx.fillStyle = on ? 'rgba(138,208,80,.18)' : 'rgba(255,255,255,.06)'; cx.fillRect(x, y, cw, 210); cx.strokeStyle = on ? '#8ad050' : 'rgba(255,255,255,.25)'; cx.lineWidth = 2; cx.strokeRect(x, y, cw, 210);
          if (!thumb('kazekin', x, y, false)) { cx.fillStyle = '#6ab030'; cx.beginPath(); for (let k = 0; k < 20; k++) { const an = k / 20 * TAU, rr = k % 2 ? 26 : 34; cx.lineTo(x + cw / 2 + Math.cos(an) * rr, y + 80 + Math.sin(an) * rr); } cx.closePath(); cx.fill(); }
          cx.fillStyle = '#deccf8'; fit(d.name, cw - 8, 13, true); cx.fillText(d.name, x + cw / 2, y + 150); const w1 = R.wins ? `追い払った ${R.wins} 回` : 'まだ追い払えていない'; fit(w1, cw - 8, 11); cx.fillStyle = R.wins ? '#e8b830' : 'rgba(222,204,248,.7)'; cx.fillText(w1, x + cw / 2, y + 172); cx.fillStyle = 'rgba(222,204,248,.5)'; fit('家（看病のあと）', cw - 8, 11); cx.fillText('家（看病のあと）', x + cw / 2, y + 192); return; }
        const beat = (REC.beaten || []).includes(d.id);
        cx.fillStyle = on ? 'rgba(0,232,200,.18)' : 'rgba(255,255,255,.06)'; cx.fillRect(x, y, cw, 210); cx.strokeStyle = on ? '#00e8c8' : 'rgba(255,255,255,.25)'; cx.lineWidth = 2; cx.strokeRect(x, y, cw, 210);
        if (!thumb(d.id, x, y, beat)) { cx.save(); cx.translate(x + cw / 2, y + 120); cx.scale(1.6, 1.6); cx.fillStyle = beat ? '#555a6a' : '#5a3a8a'; cx.fillRect(-15, -38, 30, 38); cx.restore(); }
        cx.fillStyle = '#e8b830'; cx.font = 'bold 10px sans-serif'; if (d.order) cx.fillText('BOSS ' + d.order, x + cw / 2, y + 16);
        cx.fillStyle = '#deccf8'; fit(d.name, cw - 8, 13, true); cx.fillText(d.name, x + cw / 2, y + 150);
        const mv = d.teaches && RunnerCombat.MOVES[d.teaches], w2 = beat ? '倒した（' + (mv ? mv.name : '') + '）' : '覚える技：？？？'; fit(w2, cw - 8, 11); cx.fillStyle = beat ? '#e8b830' : 'rgba(222,204,248,.7)'; cx.fillText(w2, x + cw / 2, y + 172);
        cx.fillStyle = 'rgba(222,204,248,.5)'; fit(stageOf(d).name, cw - 8, 11); cx.fillText(stageOf(d).name, x + cw / 2, y + 192);
        { const wk = weakText(d); if (wk) { cx.fillStyle = '#ff9ab0'; fit(wk, cw - 8, 11); cx.fillText(wk, x + cw / 2, y + 210); } }
      });
      cx.fillStyle = 'rgba(222,204,248,.55)'; cx.font = '11px sans-serif'; cx.fillText('ボスを選ぶと、そのボスの面へ（覚える技は、まだ仮です）', VW / 2, 384);
      if (Math.sin(t * 6) > -.3) { cx.fillStyle = '#e8b830'; cx.font = '13px sans-serif'; cx.fillText((showTouch ? 'タップ' : 'Z・Enter') + 'で 行く', VW / 2, 420); }
    }
    function drawHUD() {
      cx.textAlign = 'left'; cx.font = 'bold 14px sans-serif';
      if (CZ) {   // 感染ゲージ（満タンで寝込む）
        cx.fillStyle = 'rgba(0,0,0,.5)'; cx.fillRect(10, 10, 220, 30); cx.fillStyle = '#deccf8'; cx.font = 'bold 12px sans-serif'; cx.fillText('感染', 16, 30);
        cx.fillStyle = 'rgba(255,255,255,.15)'; cx.fillRect(52, 18, 168, 14); cx.fillStyle = infect > 70 ? '#ff4a5a' : infect > 40 ? '#e8b830' : '#8ad050'; cx.fillRect(52, 18, 168 * infect / 100, 14); cx.font = 'bold 14px sans-serif';
      } else {
      const hasDrink = REC.items && REC.items.drink && !drinkUsed;
      cx.fillStyle = 'rgba(0,0,0,.5)'; cx.fillRect(10, 10, Math.max(184, 46 + HP_MAX * 18 + (hasDrink ? 24 : 0)), 30); cx.fillStyle = '#deccf8'; cx.fillText('☂', 18, 31);
      for (let i = 0; i < HP_MAX; i++) { cx.fillStyle = i < hp ? '#00e8c8' : 'rgba(255,255,255,.15)'; cx.fillRect(38 + i * 18, 18, 14, 14); }
      if (hasDrink) { const x = 42 + HP_MAX * 18; cx.fillStyle = '#ffe070'; cx.fillRect(x + 2, 15, 9, 19); cx.fillStyle = '#fff6c0'; cx.fillRect(x + 4, 12, 5, 4); cx.fillStyle = '#c86a10'; cx.fillRect(x + 2, 24, 9, 4); }   // 予備のドリンクの印
      }
      cx.textAlign = 'right'; cx.fillStyle = '#deccf8'; cx.fillText(runTime.toFixed(1) + '秒', VW - 14, 30);
      if (showTouch && phase === 'play') { for (const b of btns()) { const on = touchKeys()[b.k]; cx.fillStyle = on ? 'rgba(0,232,200,.35)' : 'rgba(255,255,255,.1)'; cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(b.x, b.y, b.r, 0, TAU); cx.fill(); cx.stroke(); cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.font = (b.lab.length > 1 ? 11 : 16) + 'px sans-serif'; cx.fillText(b.lab, b.x, b.y + 5); } }
    }
    function card(lines, sub) {
      cx.fillStyle = 'rgba(5,4,14,.78)'; cx.fillRect(0, 0, VW, VH); cx.textAlign = 'center';
      lines.forEach((l, i) => { cx.fillStyle = i ? '#deccf8' : '#00e8c8'; cx.font = (i ? '15px' : 'bold 22px') + ' sans-serif'; cx.fillText(l, VW / 2, VH / 2 - 40 + i * 30); });
      if (sub && Math.sin(t * 6) > -.3) { cx.fillStyle = '#e8b830'; cx.font = '13px sans-serif'; cx.fillText(sub, VW / 2, VH / 2 + 90); }
    }
    function draw() {
      cx.setTransform(dpr * sc, 0, 0, dpr * sc, 0, 0);
      if (!act) { cx.fillStyle = '#05040e'; cx.fillRect(0, 0, VW, VH); cx.fillStyle = '#deccf8'; cx.textAlign = 'center'; cx.font = '14px sans-serif'; cx.fillText(phase === 'error' ? '読み込めませんでした' : '読み込み中…', VW / 2, VH / 2); return; }
      // カメラ：向いている方を少し広く見せる・縦はゆっくり追う
      let wantX = clamp(B.x - VW * (B.face > 0 ? .38 : .62), 0, map.W * map.tile - VW);
      if (arenaOn && AR) { const lo = AR.x0 - map.tile, hi = AR.x1 + map.tile - VW; wantX = hi >= lo ? clamp(B.x - VW / 2, lo, hi) : (lo + hi) / 2; }   // ボスの部屋ではカメラが部屋に止まる
      const wantY = clamp(B.y - 160, 0, Math.max(0, map.H * map.tile - VH));
      camX += (wantX - camX) * .12; camY += (wantY - camY) * .08;
      const shx = shake > 0 ? rnd(-3, 3) * shake * 3 : 0;
      cx.save(); cx.translate(shx, 0);
      drawBack(); drawTiles();
      for (const p of P) if (p.a) { cx.globalAlpha = Math.max(0, p.l / p.m); cx.fillStyle = p.c; cx.fillRect(sx(p.x) - p.s / 2, sy(p.y) - p.s / 2, p.s, p.s); }
      cx.globalAlpha = 1; drawFoes(); drawBoss(); drawCold(); drawPlayer(); drawSlash(); drawPetals();
      if (!CZ) { cx.strokeStyle = 'rgba(170,190,255,.3)'; cx.lineWidth = 1; cx.beginPath(); for (let i = 0; i < RN; i += 2) { cx.moveTo(rx[i], ry[i]); cx.lineTo(rx[i] - 6 - rainW * .06, ry[i] - rl[i]); } cx.stroke(); }
      cx.restore();
      if (flash > 0) { cx.fillStyle = `rgba(255,120,140,${flash * .25})`; cx.fillRect(0, 0, VW, VH); }
      drawHUD(); drawBossBar(); drawIntro();
      if (banner) { const a = Math.min(1, banner.t * 3, (2.6 - banner.t) * 3); cx.globalAlpha = a; cx.fillStyle = 'rgba(5,4,14,.7)'; cx.fillRect(0, 70, VW, 34); cx.fillStyle = '#00e8c8'; cx.font = 'bold 15px sans-serif'; cx.textAlign = 'center'; cx.fillText(banner.txt, VW / 2, 93); cx.globalAlpha = 1; }
      if (phase === 'intro') card(['高難易度版（試作）', '雨の町を、コンビニまで。', '←→ 移動　Z ジャンプ　X 攻撃（3 段・空中・長押しで溜め）　C ダッシュ　↓ スライド', '壁に向かって押しながら跳ぶと、壁を蹴る　（ボスを倒すと 技を覚える）'], (showTouch ? 'タップ' : 'Z・Enter') + 'で はじめる');
      if (phase === 'select') drawSelect();
      if (phase === 'learn') { const mv = RunnerCombat.MOVES[learnedNow] || {}; card(['新しい技を覚えた', mv.name || '', mv.howto || '', mv.desc || ''], (showTouch ? 'タップ' : 'Z・Enter') + 'で 続ける'); }
      if (phase === 'clear') card(['コンビニに着いた', `${runTime.toFixed(1)} 秒　／　ぶつかった ${hurts} 回`, '冷却シートと、プリン。'], (showTouch ? 'タップ' : 'Z・Enter') + 'で 戻る');
      if (phase === 'over') card(['傘が折れた……', 'もう一度、行かなきゃ。'], (showTouch ? 'タップ' : 'Z・Enter') + 'で 戻る');
      if (phase === 'story') drawStory();
      if (phase === 'warning') drawWarning();
      if (phase === 'coldend') {
        if (coldRes === 'win') { cx.fillStyle = 'rgba(5,4,14,.82)'; cx.fillRect(0, 0, VW, VH); cx.textAlign = 'center'; cx.fillStyle = '#e8b830'; cx.font = 'bold ' + Math.min(34, VW / 14) + 'px sans-serif'; cx.fillText('父ちゃんは今日も休めない！', VW / 2, VH / 2 - 10); cx.fillStyle = '#deccf8'; cx.font = '14px sans-serif'; cx.fillText(`風邪菌を追い払った　／　感染 ${Math.round(infect)}%`, VW / 2, VH / 2 + 30); if (Math.sin(t * 6) > -.3) { cx.fillStyle = '#e8b830'; cx.font = '13px sans-serif'; cx.fillText((showTouch ? 'タップ' : 'Z・Enter') + 'で 戻る', VW / 2, VH / 2 + 90); } }
        else card(['寝込んでしまった……', '子どもが、枕元にいる。'], (showTouch ? 'タップ' : 'Z・Enter') + 'で 戻る');
      }
    }

    // 試験の時だけの入口（window.__MG_TEST__ がある時だけ）
    if (typeof window !== 'undefined' && window.__MG_TEST__) window.__MG_TEST__.runnerHard = {
      get s() { return { selArt: !!SEL, selRects, VW, stage: STAGE.id, bossSprite: !!(boss ? BSPR[boss.id] : BSPR.raikaku), sprites: Object.keys(BSPR), sel: typeof RunnerBosses !== 'undefined' ? selList().map(d => d.id) : [], selIdx, gmW: GM ? { winds: GM.winds.map(q => GM.live(q)), floods: GM.floods.map(q => Math.round(GM.level(q))) } : null, gm: GM ? { strips: GM.strips.map(q => GM.live(q)), crumbles: GM.crumbles.map(c => c.st), charged: GM.charged } : null, boss: boss ? { hp: boss.hp, state: boss.state, dead: boss.dead, x: boss.x, face: boss.face, frame: BZ.frame(boss), w: BZ.spec(boss).w, grounded: boss.grounded, y: boss.y } : null, art: artVisible(), arenaOn, arena: AR, moves: C ? [...C.learned] : [], beaten: REC.beaten || [], sprite: !!SPR, spriteKey: SPR && B ? spriteKey() : null, phase, hp, falls, hurts, runTime, outcome, kills, foes: foes.map(e => ({ type: e.type, x: e.x, y: e.y, hp: e.hp, dead: e.dead, face: e.face })), invul: B && B.invul, atk: B && B.atk && B.atk.id, x: B && B.x, y: B && B.y, state: B && B.state, goal, spawn, checks: checks.map(c => !!c.got), items: items.map(it => ({ id: it.id, kind: it.kind, x: it.x, y: it.y, got: it.got })), cracks: cracks.map(k => ({ c: k.c, broken: k.broken })), hpMax: HP_MAX, recItems: REC.items || {}, drinkUsed, drops: drops.length }; },
      get cold() { return { on: !!CZ, home: !!(CZ && CZ.home), hp: cboss ? cboss.hp : null, state: cboss ? cboss.state : null, dead: cboss ? cboss.dead : null, x: cboss ? cboss.x : null, y: cboss ? cboss.y : null, infect, res: coldRes, rec: REC.cold || null, story: story ? { i: story.i, n: story.lines.length, txt: (story.lines[story.i] || {}).txt } : null, sel: selList().map(d => d.id) }; },
      heal() { hp = HP_MAX; }, hurt(n) { damage(n, 'test'); }, trace() { return { rec: rec && rec.trace, demo: demo && demo.trace }; }, demo() { return { rec: REC.demo || null, playing: !!demo, built: !!demoBuilt, i: demo ? demo.i : 0, bossIntro, end: demoEnd, recLen: rec ? rec.data.length : 0 }; }, saveRec() { recFlush(); REC.demo = { v: 1, stage: rec.stage, diff: rec.diff, moves: rec.moves, beaten: rec.beaten, items: rec.items, hpMax: rec.hpMax, seed: rec.seed, data: rec.data.slice(), time: Math.round(runTime * 10) / 10 }; rec.n = 0; rec.cur = -1; return { x: B.x, y: B.y, hp, kills, frames: REC.demo.data.reduce((a, e) => a + e[1], 0) }; }, startDemo() { if (demoData()) startDemo(); }, coldHp(n) { if (cboss) cboss.hp = n; }, infect(n) { infect = n; }, beatAll() { REC.beaten = RunnerBosses.visible().map(b => b.id); },
      bossHp(n) { if (boss) boss.hp = n; }, bossGo(st) { if (boss) { boss.state = st; boss.f = 0; boss.blocks = 0; } },
      warp(x, y) { if (B) { B.x = x; B.y = y; B.vx = B.vy = 0; act.go(B, 'fall'); } }, start() { advance(); },
    };

    try { if (mg.exposeSfx) mg.exposeSfx(Object.keys(SE), k => SE[k] && SE[k]()); } catch (_) {}   // 音の一覧（設定・試験から鳴らせる）
    resize(); initRain(); if (ro) ro.observe(body);
    loadAct(); loadSprite();
    mg.loop(dt => { update(Math.max(0, Math.min(.1, dt))); if (mg._ended) return; draw(); });

    let firstBeat = null;                                             // この回で初めて倒したボス（結果の表示とごほうび）
    return { result(reason) {
      if (ro) ro.disconnect();
      fsExit(); if (fsBtn) { fsBtn.remove(); document.removeEventListener('fullscreenchange', fsLabel); document.removeEventListener('webkitfullscreenchange', fsLabel); }
      if (outcome) reason = outcome;
      if (reason === 'clear' || reason === 'down') commit();
      if (reason === 'cold' || (reason === 'clear' && coldRes)) {   // 隠しボス（看病のあと）。効き目は通常のクリアに近く、負けても軽め
        const win = coldRes === 'win', withRun = reason === 'clear';
        const fx = win ? { childStress: -(6 + (firstBeat ? 2 : 0)), mental: 3 + (firstBeat ? 2 : 0), fatigue: 8 } : coldRes === 'lose' ? { childStress: -4, mental: -1, fatigue: 8 } : { fatigue: 4 };
        return {
          title: (win ? '🦠 父ちゃんは今日も休めない！' : coldRes === 'lose' ? '🦠 今度は自分が風邪をひいた' : '🦠 引き返した') + '（高難易度版・試作）',
          summary: (withRun ? `コンビニまで ${runTime.toFixed(1)} 秒。` : '') + (win ? '風邪菌を追い払った。子どもは、すっかり元気になっている。' : coldRes === 'lose' ? '寝込んでしまった。元気になった子どもが、枕元にやってきた。' : '')
            + `<br>感染 ${Math.round(infect)}%` + (firstBeat ? `<br>${firstBeat.name} を倒した。` : ''),
          fx, time: 40, sp: firstBeat ? 1 : 0,
          log: win ? '子どもの風邪がうつりかけたが、気合いで追い払った（高難易度版）。' : coldRes === 'lose' ? '子どもは元気になったが、看病していた自分が風邪で寝込んだ（高難易度版）。' : '看病のあと、途中で引き返した（高難易度版）。',
          cutin: win ? ['happy', 'ふふん、そう簡単に倒れてられないのよ！'] : coldRes === 'lose' ? ['tired', '……今度はあたしが風邪ひいたわ……'] : null,
        };
      }
      const clear = reason === 'clear', down = reason === 'down';
      const mv = firstBeat && RunnerCombat.MOVES[firstBeat.teaches];
      // 本編への効き目：通常版（クリアで育児ストレス −8・精神 +2・疲労 +8）と同じくらい。初めてボスを倒した回は少し多め
      const fx = clear ? { childStress: -(6 + (firstBeat ? 2 : 0)), mental: 2 + (firstBeat ? 2 : 0), fatigue: 8 } : down ? { childStress: -2, mental: -3, fatigue: 8 } : { fatigue: 4 };
      return {
        title: (clear ? '☔ コンビニまで着いた' : down ? '☔ 傘が折れた' : '☔ 引き返した') + '（高難易度版・試作）',
        summary: (clear ? `冷却シートと、いつものプリンを買えた。<br>${runTime.toFixed(1)} 秒　ぶつかった <span class="${hurts ? 'down' : 'up'}">${hurts}</span> 回` : `ぶつかった ${hurts} 回`)
          + (firstBeat ? `<br>${firstBeat.name} を倒した。新しい技 <span class="up">${mv ? mv.name : ''}</span>` : ''),
        fx, time: clear || down ? 40 : 20, sp: firstBeat ? 1 : 0,
        log: clear ? '豪雨の中、傘を振るって町を抜け、コンビニまで行った（高難易度版）。' + (firstBeat ? firstBeat.name + 'を倒した。' : '') : down ? '豪雨の中で傘が折れて、引き返した（高難易度版）。' : '買い出し（高難易度版）の途中で引き返した。',
        cutin: clear ? ['happy', '……ずぶ濡れだけど、買えたわよ。熱、下がるといいわね。'] : down ? ['tired', '……今日はここまで。明日こそ、ね。'] : null,
      };
    } };
  },
});
