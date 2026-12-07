// logic.js — 決定的なロジック。DOM・three.js・Math.random を使わない。
// 固定60Hz。座標は (x, z) の平面、角度 a の向きは (cos a, sin a)。

export const C = {
  DT: 1 / 60,
  ARENA_R: 66, // 浮島の半径(第15版で 48 → 66。城(一辺約92m)がすっぽり載る。城の外へは出られない)
  // 安全な範囲: SHRINK_START から縮みはじめ、SHRINK_END で SAFE_MIN、長引くと FINAL_END までに SAFE_END へ。外にいると継続ダメージ(落ちない)
  SAFE_MIN: 11, SHRINK_START: 40, SHRINK_END: 110, SAFE_END: 4, FINAL_START: 120, FINAL_END: 150, SAFE_DMG: 6, SAFE_DMG_RISE: 0.35, SAFE_TICK: 0.5,
  ARENA_R_MIN: 11, // (古い名前。SAFE_MIN と同じ)
  JUMP_V: 9.5, JUMP_BUF: 0.12, // ジャンプ: 高さ約1.5m。低い植え込みに乗れ、地をはう技を飛び越せる
  MOVE_SPEED: 7.0, MOVE_RATE: 14,
  DODGE_DIST: 6.5, DODGE_TIME: 0.26, DODGE_IFRAME: 0.20, DODGE_CD: 1.2,
  HP: 120, MANA: 100, MANA_REGEN: 6, ATK_COST: 1.4, // 第15版: 魔力は厳しめ(戻りは毎秒13 → 6、攻撃の消費は1.4倍、特殊は28〜30)。足りない分は魔力の結晶で補う
  ITEM_R: 1.3, // アイテムに触れる距離
  RADIUS: 0.7,
  KB_DECAY: 3.6, KB_HP_SCALE: 0.8,
  CAST_BUF: 0.20, DODGE_BUF: 0.15,
  CHARGE_T: 0.75, CHARGE_HOLD: 1.4, POW_COST: 1.2, // 溜め: 構えのあと押し続けて CHARGE_T 秒で強化技。満ちてから CHARGE_HOLD 秒で自動的に放つ
  // 必殺技(第14版): ゲージが満ちたら撃てる。与えたダメージ・受けたダメージ・時間で溜まる。ラウンドをまたいで持ち越す
  ULT_MAX: 100, ULT_DEAL: 0.4, ULT_TAKE: 0.25, ULT_TIME: 0.4, ULT_WIND: 0.6, ULT_GAP: 0.45, ULT_END: 0.5,
  COUNTDOWN: 3.0, ROUND_END: 3.2,
  SPAWN_R: 35, BEAST_T: 12, IMP_CD: 6,
  // 戦いを避ける人への対策(第29版): 相手とダメージのやり取りがないまま IDLE_MARK 秒たつと居場所がばれ、IDLE_HURT 秒たつと体力が減り続ける。撃破すると回復する
  IDLE_GRACE: 12, IDLE_MARK: 15, IDLE_HURT: 25, IDLE_DPS: 3, KILL_HEAL: 30, KILL_MANA: 40, KILL_ULT: 20, PICK_R: 2.4, // 出発点は門の外。PICK_R: 落ちている杖に手が届く距離
  LEVEL_H: 2.6, LEVEL_HP: 80, MAX_PROPS: 48,
  HOLD_TIME: 6, THROW_SPEED: 34, SLAM_SPEED: 11,
  LVL: 2.2, STEP_UP: 0.6, GRAV: 30, // 高台1段の高さ、歩いて上がれる段差、落ちる速さ
};

export const EL_NAMES = ['', '火', '氷', '雷', '土', '風', '重力', '闇', '草', '獣', '刃'];
export const NUM_EL = 10; // 第21版: 獣(召喚と変身)・刃(切り裂く)を追加
const ELC = ['', 'F', 'I', 'L', 'E', 'W', 'G', 'D', 'P', 'B', 'S'];
export function spellKey(a, b) { return a <= b ? ELC[a] + ELC[b] : ELC[b] + ELC[a]; }

// 属性は3つ選ぶ(第14版): 攻撃(左クリック)・移動(Shift)・特殊(右クリック。攻撃ではなく、自己強化や相手の状態変化)。
// 必殺技(Q)は、選んだ3つの属性の組み合わせだけで決まる: 3組の組み合わせ技(下の2文字の技)を、強化した形で続けて放つ。
// sdmg = 建物へのダメージ
export const SPELLS = {
  // 攻撃: 軽くて連発できる
  aF: { key: 'aF', name: '火球', cost: 8, windup: 0.22, recover: 0.24, kind: 'proj', speed: 22, r: 0.6, dmg: 9, aoe: 3.2, aoeDmg: 7, burn: 2, kb: 6, life: 1.4, tier: 1, sdmg: 16, aoeSdmg: 12 },
  aI: { key: 'aI', name: '氷槍', cost: 6, windup: 0.16, recover: 0.22, kind: 'proj', speed: 38, r: 0.45, dmg: 9, slow: 2.4, kb: 3, life: 0.9, tier: 1, sdmg: 10 },
  aL: { key: 'aL', name: '雷撃', cost: 7, windup: 0.26, recover: 0.26, kind: 'beam', range: 15, w: 0.8, dmg: 10, chainR: 8, chainDmg: 7, chainN: 3, stun: 0.15, kb: 2, tier: 1, sdmg: 10 },
  aE: { key: 'aE', name: '岩弾', cost: 9, windup: 0.30, recover: 0.28, kind: 'proj', speed: 21, r: 0.9, dmg: 13, kb: 16, stun: 0.25, life: 1.3, tier: 2, sdmg: 55 },
  aW: { key: 'aW', name: '風刃', cost: 6, windup: 0.14, recover: 0.20, kind: 'wave', speed: 28, r: 1.2, dmg: 5, kb: 14, life: 0.55, tier: 1, sdmg: 6 },
  aG: { key: 'aG', name: '重力弾', cost: 8, windup: 0.24, recover: 0.24, kind: 'proj', speed: 23, r: 0.7, dmg: 10, kb: -12, slow: 0.8, life: 1.2, tier: 1, sdmg: 14 },   // 当たった相手を手前へ引き寄せる
  aD: { key: 'aD', name: '影弾', cost: 7, windup: 0.18, recover: 0.24, kind: 'proj', ghost: true, speed: 23, r: 0.55, dmg: 7, drain: 0.2, kb: 2, life: 1.4, tier: 1, sdmg: 8 },      // 与えた分の半分を吸う
  aP: { key: 'aP', name: '葉刃', cost: 6, windup: 0.15, recover: 0.20, kind: 'proj', home: 3.2, speed: 24, r: 0.45, dmg: 6, pois: 4, kb: 2, life: 1.3, tier: 1, sdmg: 6 },       // 毒(3秒)
  aB: { key: 'aB', name: '使い魔', cost: 12, windup: 0.20, recover: 0.24, kind: 'summon', prop: 'imp', dist: 1.7, max: 3, dmg: 4, kb: 3, tier: 1 },                 // 小さな魔物を出す。相手を追いかけてかみつく(3体まで)
  aS: { key: 'aS', name: '斬撃', cost: 5, windup: 0.14, recover: 0.20, kind: 'cone', range: 4.8, half: 0.95, dmg: 13, kb: 5, tier: 1, sdmg: 30 },                    // 目の前を横に切り裂く。届く相手・物すべてに当たる
  // 特殊: 攻撃ではない。自己強化(buff)か、相手の状態を変える。待ち時間(cd)がある
  sF: { key: 'sF', name: '焔纏い', cost: 28, windup: 0.30, recover: 0.25, kind: 'buff', el: 1, dur: 6, cd: 11, tier: 0 },          // 自分の技の威力が上がり、当てた相手が燃える
  sI: { key: 'sI', name: '凍気', cost: 28, windup: 0.30, recover: 0.25, kind: 'buff', el: 2, dur: 5, cd: 11, r: 5.5, tier: 0 },    // まわりの相手の足を鈍らせ続ける
  sL: { key: 'sL', name: '雷走り', cost: 28, windup: 0.25, recover: 0.20, kind: 'buff', el: 3, dur: 5, cd: 11, tier: 0 },          // 足と構えが速くなる
  sE: { key: 'sE', name: '岩鎧', cost: 30, windup: 0.35, recover: 0.25, kind: 'buff', el: 4, dur: 5, cd: 12, tier: 0 },            // 受けるダメージ半分、のけぞらず、構えが崩れない
  sW: { key: 'sW', name: '風の護り', cost: 28, windup: 0.25, recover: 0.20, kind: 'buff', el: 5, dur: 4, cd: 11, r: 2.8, tier: 0 }, // 飛んでくる弾を吹き散らし、高く跳べる
  sG: { key: 'sG', name: '重力の枷', cost: 30, windup: 0.35, recover: 0.30, kind: 'curse', el: 6, r: 9, slow: 3, lock: 3, cd: 11, tier: 0 }, // まわりの相手を重くする: 足が鈍り、移動スキルを封じ、宙にいれば落とす
  sD: { key: 'sD', name: '闇隠れ', cost: 28, windup: 0.25, recover: 0.20, kind: 'buff', el: 7, dur: 4.5, cd: 12, tier: 0 },        // 姿を消す(攻撃すると解ける)
  sP: { key: 'sP', name: '光合成', cost: 30, windup: 0.35, recover: 0.25, kind: 'buff', el: 8, dur: 5, cd: 12, heal: 6, tier: 0 }, // 体力がじわじわ戻り、火・毒・種が消える
  sB: { key: 'sB', name: '大獣召喚', cost: 30, windup: 0.40, recover: 0.30, kind: 'summon', prop: 'ogre', one: true, dist: 2.4, cd: 10, dmg: 15, kb: 13, sdmg: 40, tier: 0 }, // 大きな魔物を1体出す。体力が多く、重い一撃で殴る
  sS: { key: 'sS', name: '刃の構え', cost: 28, windup: 0.25, recover: 0.20, kind: 'buff', el: 10, dur: 6, cd: 12, pois: 3, tier: 0 },   // 自分の技の威力が上がり、当てた相手に裂傷(じわじわ減る)
  // 移動: 魔力は使わず、待ち時間(cd)で回す。回避を兼ねる
  mF: { key: 'mF', name: '爆炎跳び', cost: 0, kind: 'dash', dist: 8, time: 0.30, iframe: 0.16, cd: 2.0, aoe: 2.8, dmg: 10, kb: 10, sdmg: 10, tier: 1 }, // 出発点で爆発
  mI: { key: 'mI', name: '氷滑り', cost: 0, kind: 'dash', dist: 7.5, time: 0.42, iframe: 0.20, cd: 1.6, pillar: true, tier: 0 },                // 出発点に氷の柱を残す
  mL: { key: 'mL', name: '迅雷', cost: 0, kind: 'blink', dist: 8, dmg: 6, stun: 0.2, kb: 4, cd: 2.0, fwd: true, tier: 1 },                       // 一瞬で移動、通り道を痺れさせる
  mE: { key: 'mE', name: '岩跳び', cost: 0, kind: 'dash', dist: 5.5, time: 0.30, iframe: 0.30, cd: 1.7, quake: 3.0, dmg: 8, kb: 11, sdmg: 20, fwd: true, tier: 1 }, // 着地で衝撃波
  mW: { key: 'mW', name: '疾風', cost: 0, kind: 'dash', dist: 9, time: 0.24, iframe: 0.18, cd: 1.5, tier: 0 },                                // 遠く・速く・すぐ使える
  mG: { key: 'mG', name: '引力跳び', cost: 0, kind: 'dash', dist: 7, time: 0.30, iframe: 0.20, cd: 2.0, quake: 5, dmg: 6, kb: -11, stun: 0.3, sdmg: 0, fwd: true, tier: 1 }, // 着地でまわりを引き寄せ、一瞬止める
  mD: { key: 'mD', name: '影潜り', cost: 0, kind: 'dash', dist: 7.5, time: 0.50, iframe: 0.50, cd: 2.3, tier: 0 },                                              // 動いている間ずっと無敵
  mP: { key: 'mP', name: '蔓跳び', cost: 0, kind: 'dash', dist: 7, time: 0.30, iframe: 0.18, cd: 2.6, heal: 4, tier: 0 },                                       // 体力が少し戻る
  mB: { key: 'mB', name: '獣跳び', cost: 0, kind: 'dash', dist: 8, time: 0.28, iframe: 0.20, cd: 2.0, quake: 2.6, dmg: 9, kb: 8, sdmg: 10, fwd: true, tier: 1 }, // 飛びかかり、着地でかみつく
  mS: { key: 'mS', name: '一閃', cost: 0, kind: 'blink', dist: 7.5, dmg: 12, stun: 0, kb: 3, cd: 2.3, fwd: true, tier: 1 },                                   // 一瞬で駆け抜け、通り道を斬る
  // 獣化(獣を3つそろえた必殺技)の間だけ使う技
  zC: { key: 'zC', name: '竜の息', cost: 0, windup: 0.25, recover: 0.22, kind: 'cone', range: 9.5, half: 0.5, dmg: 14, burn: 2.5, kb: 6, tier: 2, sdmg: 45 },
  zR: { key: 'zR', name: '咆哮', cost: 0, windup: 0.25, recover: 0.30, kind: 'nova', r: 7, dmg: 9, kb: 13, stun: 0.5, cd: 4, tier: 2 },
  // 獣・刃を含む組み合わせ技(必殺技の中で出る)
  BB: { key: 'BB', name: '獣王の群れ', cost: 30, windup: 0.4, recover: 0.3, kind: 'summon', prop: 'ogre', dist: 2.6, dmg: 15, kb: 13, sdmg: 40, tier: 2 },
  SS: { key: 'SS', name: '次元斬', cost: 26, windup: 0.3, recover: 0.3, kind: 'rend', len: 30, w: 2.4, delay: 0.5, dmg: 28, kb: 6, stun: 0.3, tier: 2, sdmg: 400 }, // 空間ごと切り裂く: 一瞬おいて、線の上の相手・壁・物をまとめて断つ(壁の向こうにも届く)
  BS: { key: 'BS', name: '牙の群れ', cost: 28, windup: 0.3, recover: 0.3, kind: 'summon', prop: 'imp', n: 3, dist: 2.0, dmg: 5, kb: 3, el: 10, tier: 1 },
  // 組み合わせ技: 2つの属性の組み合わせ(同じ属性2つは固有の技)。第14版からは必殺技の中でだけ出る
  FF: { key: 'FF', els: [1, 1], name: '大火球', cost: 30, windup: 0.42, recover: 0.30, kind: 'proj', speed: 21, r: 0.9, dmg: 28, aoe: 4.4, aoeDmg: 20, kb: 12, life: 2.4, tier: 2, sdmg: 40, aoeSdmg: 30 },
  II: { key: 'II', els: [2, 2], name: '氷槍の雨', cost: 30, windup: 0.26, recover: 0.32, kind: 'fan', n: 5, spread: 0.44, speed: 34, r: 0.45, dmg: 8, slow: 2.0, kb: 3, life: 0.8, tier: 1, sdmg: 10 },
  LL: { key: 'LL', els: [3, 3], name: '連鎖雷', cost: 22, windup: 0.34, recover: 0.30, kind: 'beam', range: 17, w: 0.9, dmg: 16, chainR: 9, chainDmg: 10, stun: 0.25, kb: 2, tier: 1, sdmg: 14 },
  EE: { key: 'EE', els: [4, 4], name: '岩石転がし', cost: 26, windup: 0.30, recover: 0.28, kind: 'summon', prop: 'boulder', dist: 2.7, launch: 16, tier: 2 },
  FI: { key: 'FI', els: [1, 2], name: '蒸気爆発', cost: 26, windup: 0.14, recover: 0.40, kind: 'cone', range: 7, half: 0.87, dmg: 8, kb: 24, reflect: true, tier: 2, sdmg: 14 },
  FL: { key: 'FL', els: [1, 3], name: '流星', cost: 40, windup: 0.35, recover: 0.40, kind: 'meteor', delay: 0.95, r: 5.2, dmg: 44, kb: 16, minR: 4, maxR: 24, tier: 3, sdmg: 95 },
  FE: { key: 'FE', els: [1, 4], name: '爆弾岩', cost: 30, windup: 0.20, recover: 0.25, kind: 'summon', prop: 'bomb', dist: 2.2, tier: 2, aoe: 5.0, dmg: 34, kb: 14, sdmg: 85 },
  IL: { key: 'IL', els: [2, 3], name: '氷晶壁', cost: 22, windup: 0.12, recover: 0.20, kind: 'wall', dist: 3.2, n: 3, gap: 1.9, tier: 0 },
  IE: { key: 'IE', els: [2, 4], name: '氷のゴーレム', cost: 38, windup: 0.40, recover: 0.30, kind: 'summon', prop: 'golem', one: true, dist: 2.4, tier: 1, dmg: 11, kb: 12, sdmg: 30 },
  LE: { key: 'LE', els: [3, 4], name: '磁力つかみ', cost: 14, windup: 0.15, recover: 0.15, kind: 'grab', range: 16, reach: 5.5, tier: 2 },
  WW: { key: 'WW', els: [5, 5], name: '竜巻', cost: 30, windup: 0.35, recover: 0.30, kind: 'tornado', speed: 6.5, r: 3.6, dur: 4.5, dmg: 4, endDmg: 10, kb: 15, tier: 1, sdmg: 10 },
  FW: { key: 'FW', els: [1, 5], name: '火炎波', cost: 24, windup: 0.25, recover: 0.30, kind: 'wave', speed: 15, r: 1.6, dmg: 15, kb: 5, life: 0.85, burn: 3, tier: 2, sdmg: 25 },
  IW: { key: 'IW', els: [2, 5], name: '吹雪', cost: 28, windup: 0.30, recover: 0.30, kind: 'zone', zone: 'blizzard', r: 6, dur: 4, dmg: 2, minR: 3, maxR: 18, tier: 1 },
  LW: { key: 'LW', els: [3, 5], name: '雷雲', cost: 28, windup: 0.30, recover: 0.30, kind: 'zone', zone: 'storm', r: 4.5, dur: 4, dmg: 5, stun: 0.15, kb: 3, minR: 3, maxR: 18, tier: 1, sdmg: 8 },
  EW: { key: 'EW', els: [4, 5], name: '岩の輪', cost: 30, windup: 0.30, recover: 0.25, kind: 'orbit', range: 10, min: 3, max: 6, dur: 4, dmg: 9, kb: 9, launch: 24, tier: 1, sdmg: 15 },
  // ---- 重力 ----
  GG: { key: 'GG', name: 'ブラックホール', cost: 38, windup: 0.38, recover: 0.30, kind: 'zone', zone: 'hole', r: 6, dur: 3.2, dmg: 2, endDmg: 8, kb: 13, minR: 3, maxR: 18, tier: 2, sdmg: 20 },
  FG: { key: 'FG', name: '隕石群', cost: 36, windup: 0.35, recover: 0.40, kind: 'meteor', n: 3, spread: 2.6, stagger: 0.2, delay: 0.7, r: 3.4, dmg: 22, kb: 10, minR: 4, maxR: 22, tier: 2, sdmg: 50 },
  IG: { key: 'IG', name: '氷塊落とし', cost: 28, windup: 0.28, recover: 0.30, kind: 'meteor', delay: 0.6, r: 3.4, dmg: 24, kb: 9, slow: 2, leave: 'pillar', minR: 3, maxR: 20, tier: 2, sdmg: 40 },
  LG: { key: 'LG', name: '引雷', cost: 22, windup: 0.30, recover: 0.30, kind: 'beam', range: 17, w: 0.9, dmg: 15, chainR: 0, chainDmg: 0, stun: 0.5, kb: -17, tier: 1, sdmg: 12 },
  EG: { key: 'EG', name: '瓦礫嵐', cost: 28, windup: 0.30, recover: 0.30, kind: 'telek', range: 8, min: 3, speed: 24, tier: 2 },
  WG: { key: 'WG', name: '真空波', cost: 22, windup: 0.20, recover: 0.35, kind: 'cone', range: 10, half: 0.6, dmg: 7, kb: -20, tier: 1, sdmg: 6 },
  // ---- 闇 ----
  DD: { key: 'DD', name: '奈落', cost: 30, windup: 0.32, recover: 0.30, kind: 'zone', zone: 'abyss', r: 5, dur: 4.5, dmg: 1.2, minR: 3, maxR: 18, tier: 1 },
  GD: { key: 'GD', name: '重圧', cost: 32, windup: 0.30, recover: 0.35, kind: 'meteor', delay: 0.55, r: 4.4, dmg: 20, kb: -5, stun: 0.6, minR: 3, maxR: 20, tier: 2, sdmg: 50 },
  FD: { key: 'FD', name: '黒炎', cost: 28, windup: 0.34, recover: 0.30, kind: 'proj', speed: 20, r: 0.8, dmg: 14, aoe: 3.4, aoeDmg: 10, aoeFx: true, burn: 4, drain: 0.5, kb: 6, life: 1.8, tier: 2, sdmg: 24, aoeSdmg: 18 },
  ID: { key: 'ID', name: '氷の棺', cost: 30, windup: 0.30, recover: 0.32, kind: 'proj', speed: 32, r: 0.65, dmg: 14, stun: 1.0, slow: 2.5, kb: 1, life: 1.0, tier: 2, sdmg: 10 },
  LD: { key: 'LD', name: '呪雷', cost: 22, windup: 0.32, recover: 0.30, kind: 'beam', range: 16, w: 0.9, dmg: 13, chainR: 0, chainDmg: 0, stun: 0.2, kb: 2, manaBurn: 35, drain: 0.5, tier: 1, sdmg: 12 },
  ED: { key: 'ED', name: '影の檻', cost: 28, windup: 0.25, recover: 0.28, kind: 'cage', n: 6, ringR: 2.7, prop: 'spire', dmg: 10, kb: 0, root: 0.7, minR: 3, maxR: 16, tier: 1 },
  WD: { key: 'WD', name: '闇霧', cost: 22, windup: 0.20, recover: 0.25, kind: 'zone', zone: 'mist', r: 6.5, dur: 5.5, minR: 0, maxR: 16, tier: 0 },
  // ---- 草 ----
  PP: { key: 'PP', name: '茨の森', cost: 28, windup: 0.30, recover: 0.30, kind: 'zone', zone: 'thorns', r: 5, dur: 6, dmg: 1, root: 0.8, minR: 3, maxR: 16, tier: 1 },
  GP: { key: 'GP', name: '根縛り', cost: 24, windup: 0.25, recover: 0.30, kind: 'wave', speed: 22, r: 1.3, dmg: 9, kb: -4, root: 1.3, life: 0.7, tier: 1, sdmg: 8 },
  DP: { key: 'DP', name: '吸命の種', cost: 24, windup: 0.22, recover: 0.28, kind: 'proj', speed: 26, r: 0.55, dmg: 6, leech: 5, kb: 1, life: 1.2, tier: 1, sdmg: 6 },
  FP: { key: 'FP', name: '野火', cost: 28, windup: 0.30, recover: 0.30, kind: 'zone', zone: 'blaze', r: 4.2, dur: 4.5, dmg: 1.2, minR: 3, maxR: 16, tier: 1 },
  IP: { key: 'IP', name: '霜の蔦', cost: 26, windup: 0.22, recover: 0.35, kind: 'nova', r: 6.5, dmg: 10, kb: 0, root: 1.1, slow: 2.5, tier: 1 },
  LP: { key: 'LP', name: '雷の樹', cost: 32, windup: 0.30, recover: 0.30, kind: 'summon', prop: 'totem', one: true, dist: 2.6, range: 8.5, dmg: 5, stun: 0.1, kb: 2, every: 0.8, tier: 1 },
  EP: { key: 'EP', name: '癒しの大樹', cost: 30, windup: 0.35, recover: 0.30, kind: 'summon', prop: 'tree', one: true, dist: 2.4, range: 5.5, heal: 3.5, tier: 0 },
  WP: { key: 'WP', name: '毒花粉', cost: 22, windup: 0.20, recover: 0.30, kind: 'cone', range: 10, half: 0.75, dmg: 5, kb: 4, pois: 5, slow: 1.5, tier: 1, sdmg: 0 },
};
// 獣・刃 × もとの8属性: 相手の属性の効果が乗る(群れのかみつき / 飛ぶ大斬撃)
export const RIDER = [null, { burn: 2.5 }, { slow: 2.2 }, { stun: 0.35 }, { stun: 0.2 }, { slow: 0.6 }, { slow: 1.2 }, { drain: 0.5 }, { pois: 4 }, null, { pois: 3 }];
{ const KAN = ['', '炎', '氷', '雷', '岩', '嵐', '重', '闇', '森'];
  for (let x = 1; x <= 8; x++) {
    const kb = x === 6 ? -9 : x === 4 || x === 5 ? 14 : 8;
    SPELLS[ELC[x] + 'B'] = { key: ELC[x] + 'B', name: KAN[x] + 'の群れ', cost: 28, windup: 0.3, recover: 0.3, kind: 'summon', prop: 'imp', n: 3, dist: 2.0, dmg: 5, kb: 3, el: x, tier: 1 };
    SPELLS[ELC[x] + 'S'] = { key: ELC[x] + 'S', name: KAN[x] + '断ち', cost: 26, windup: 0.3, recover: 0.3, kind: 'wave', speed: 30, r: 2.4, dmg: 20, kb, life: 0.7, tier: 2, sdmg: 40, ...RIDER[x] };
  } }
export const SPELL_KEYS = [];
for (let a = 1; a <= NUM_EL; a++) for (let b = a; b <= NUM_EL; b++) SPELL_KEYS.push(spellKey(a, b));
export const ATK_KEYS = ELC.slice(1).map((c) => 'a' + c), MOVE_KEYS = ELC.slice(1).map((c) => 'm' + c), SPC_KEYS = ELC.slice(1).map((c) => 's' + c);
for (const k of [...SPELL_KEYS, ...ATK_KEYS, ...MOVE_KEYS, ...SPC_KEYS]) if (!SPELLS[k]) throw new Error('スキルが足りない: ' + k);
export const BEAST_KEYS = ['zC', 'zR'];
export const ALL_KEYS = [...ATK_KEYS, ...SPC_KEYS, ...SPELL_KEYS, ...MOVE_KEYS, ...BEAST_KEYS];
// 第9版: どの技も「構え」を長くして連射を下げる(攻撃は最低0.30秒、特殊は最低0.42秒)。放ったあとの戻りも長め
for (const k of [...ATK_KEYS, ...SPELL_KEYS]) {
  const sp = SPELLS[k], atk = k[0] === 'a';
  if (atk) sp.cost = Math.round(sp.cost * C.ATK_COST);
  sp.windup = +Math.max(sp.kind === 'grab' ? 0.25 : atk ? 0.30 : 0.42, sp.windup * (atk ? 1.65 : 1.45)).toFixed(2);
  sp.recover = +(sp.recover * 1.3).toFixed(2);
}
// 長押し(攻撃だけ): 溜めきって放つと、同じ攻撃が少しだけ強くなる(演出なし)。魔力は POW_COST 倍
// 組み合わせ技の強化形(威力・範囲・効果時間・数が一回り上)は、必殺技の中で使う
export const POW = {};
const CHG_SCALE = { dmg: 1.3, aoeDmg: 1.3, chainDmg: 1.3, sdmg: 1.3, aoeSdmg: 1.3, kb: 1.15, aoe: 1.12, r: 1.12, range: 1.1, speed: 1.08, slow: 1.15, stun: 1.15, pois: 1.2 };
const POW_SCALE = { dmg: 1.5, aoeDmg: 1.5, chainDmg: 1.5, endDmg: 1.5, sdmg: 1.7, aoeSdmg: 1.7, kb: 1.3, aoe: 1.3, r: 1.3, range: 1.25, chainR: 1.3, stun: 1.3, slow: 1.3, root: 1.3, burn: 1.3, pois: 1.4, leech: 1.3, dur: 1.35, launch: 1.3, manaBurn: 1.3, recover: 1.25, speed: 1.12 };
for (const k of [...ATK_KEYS, ...SPELL_KEYS]) {
  const sp = SPELLS[k], o = { ...sp, pow: true }, atk = k[0] === 'a', SC = atk ? CHG_SCALE : POW_SCALE;
  for (const f in SC) if (typeof o[f] === 'number') o[f] = +(o[f] * SC[f]).toFixed(2);
  if (atk) o.cost = Math.round(sp.cost * C.POW_COST);
  else {
    if (sp.kind === 'fan' || sp.kind === 'wall' || sp.kind === 'cage' || (sp.kind === 'meteor' && sp.n)) o.n = sp.n + 2;
    if (sp.kind === 'orbit') o.max = sp.max + 2;
    o.tier = Math.min(3, (sp.tier || 0) + 1); o.cost = 0;
  }
  POW[k] = o;
}
POW.zC = { ...SPELLS.zC, pow: true, dmg: 18, range: 11, cost: 0 }; POW.zR = { ...SPELLS.zR, pow: true };
const defOf = (key, pow) => (pow && POW[key]) || SPELLS[key];
// 属性3つ(攻撃・移動・特殊の順)→ それぞれのスキル
export function skillsOf(a, b, c) { return { atk: 'a' + ELC[a], mov: 'm' + ELC[b], spc: 's' + ELC[c ?? a] }; }
export const DEFAULT_ELS = [1, 5, 3];
// ステージに置くアイテム(第15版): 触れると取れ、しばらくするとまた出る。first = ラウンドが始まってから最初に出るまでの秒数
export const ITEMS = { hp: { amt: 35, respawn: 40, first: 0 }, mana: { amt: 40, respawn: 20, first: 0 }, ult: { amt: 25, respawn: 35, first: 12 } };
// 必殺技: 3つの属性の組み合わせだけで決まる(どの枠に入れたかは関係ない)。小さい順に並べ、3組の組み合わせ技を続けて放つ
const ULT_KAN = ['', '炎', '氷', '雷', '岩', '嵐', '重', '闇', '森', '獣', '刃'];
export function ultOf(els) {
  const t = els.slice(0, 3).sort((x, y) => x - y);
  if (t[0] === 9 && t[2] === 9) return { els: t, keys: [], hitEls: t, name: '竜化', beast: true }; // 獣を3つそろえた時だけ: ドラゴンに変身する
  if (t[0] !== t[2] && (t[0] === t[1] || t[1] === t[2])) { // 2属性(第26版): どちらが多くても、どの枠に入れても同じ。それぞれの属性の大技 → 2つを合わせた技
    const p = t[0], q = t[2];
    return { els: [p, q, p], keys: [spellKey(p, p), spellKey(q, q), spellKey(p, q)], hitEls: [p, q, p], name: '極・' + ULT_KAN[p] + ULT_KAN[q] };
  }
  return { els: t, keys: [spellKey(t[0], t[1]), spellKey(t[1], t[2]), spellKey(t[0], t[2])], hitEls: [t[0], t[1], t[2]], name: '極・' + t.map((i) => ULT_KAN[i]).join('') };
}

// 動かせる物体。push = 歩いて押せる割合、dmg/sdmg = 投げつけたときの威力
export const PROP = {
  rubble: { r: 0.6, hp: 40, mass: 1, life: 999, dmg: 24, sdmg: 40, push: 0.25 },
  chunk: { r: 0.5, hp: 20, mass: 0.8, life: 9, dmg: 16, sdmg: 25, push: 0.4 },
  boulder: { r: 1.15, hp: 90, mass: 3, life: 25, dmg: 36, sdmg: 80, push: 0 },
  crate: { r: 0.6, hp: 16, mass: 0.6, life: 999, dmg: 12, sdmg: 10, push: 0.6 },
  bomb: { r: 0.6, hp: 10, mass: 0.8, life: 3.2, dmg: 8, sdmg: 0, push: 0.5 },
  pillar: { r: 1.0, hp: 40, mass: 2, life: 4.5, dmg: 20, sdmg: 30, push: 0 },
  golem: { r: 0.95, hp: 50, mass: 2.5, life: 10, dmg: 28, sdmg: 40, push: 0 },
  barrel: { r: 0.55, hp: 12, mass: 0.7, life: 999, dmg: 8, sdmg: 0, push: 0.5 },
  spire: { r: 0.8, hp: 45, mass: 2, life: 5, dmg: 18, sdmg: 25, push: 0 },   // 影の檻の柱
  totem: { r: 0.7, hp: 40, mass: 2, life: 9, dmg: 16, sdmg: 20, push: 0 },   // 雷の樹: 近くの相手に雷を落とす
  tree: { r: 1.0, hp: 110, mass: 3, life: 9, dmg: 24, sdmg: 40, push: 0 },   // 癒しの大樹: 近くの持ち主を回復
  imp: { r: 0.45, hp: 12, mass: 0.6, life: 7, dmg: 8, sdmg: 5, push: 0 },     // 使い魔(小型): 弱いが速い
  ogre: { r: 1.1, hp: 85, mass: 3, life: 14, dmg: 30, sdmg: 40, push: 0 },    // 大獣(大型): 遅いが硬く、一撃が重い
};
// 歩いて殴る魔物(ゴーレム・使い魔・大獣): 速さ、殴るまでの溜め、次までの間、ダメージのもとになる技
export const MON = { golem: { speed: 4.4, wind: 0.4, cd: 1.3, key: 'IE' }, imp: { speed: 7.4, wind: 0.22, cd: 0.8, key: 'aB' }, ogre: { speed: 4.6, wind: 0.45, cd: 1.4, key: 'sB' } };
const FIXED = { golem: 1, pillar: 1, spire: 1, totem: 1, tree: 1, imp: 1, ogre: 1 }; // 出した人が置いた物(岩の輪や瓦礫嵐では動かさない)

export const DIFF = {
  easy:   { react: 0.50, aimErr: 0.24, dodgeP: 0.12, gap: [1.3, 2.4], smart: 0.35, lead: 0.3, loadGap: 0.34, notice: 0.4 },
  normal: { react: 0.30, aimErr: 0.12, dodgeP: 0.42, gap: [0.7, 1.5], smart: 0.65, lead: 0.7, loadGap: 0.22, notice: 0.6 },
  hard:   { react: 0.18, aimErr: 0.055, dodgeP: 0.78, gap: [0.3, 0.8], smart: 0.9, lead: 0.95, loadGap: 0.13, notice: 0.9 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = Math.hypot;

function rnd(s) {
  let t = (s.rngS = (s.rngS + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function neutralInput() {
  return { mx: 0, mz: 0, aim: 0, aimDist: 12, aimY: null, cast: false, special: false, dodge: false, jump: false, pick: false, ult: false, hasAim: false, hold: false, holdS: false }; // hold / holdS: 攻撃・特殊のボタンを押し続けている
}

export function createMatch(opt = {}) {
  const s = {
    rngS: (opt.seed ?? 1) | 0,
    diff: opt.difficulty || 'normal',
    roundsToWin: opt.roundsToWin ?? 2,
    time: 0, round: 0, phase: 'countdown', phaseT: C.COUNTDOWN, fightT: 0,
    arenaR: C.ARENA_R, safeR: C.ARENA_R + 4, safeT: 0,
    ents: [], projs: [], meteors: [], rends: [], props: [], blocks: [], zones: [], terr: [], staffs: [], items: [],
    events: [], nextId: 1,
    roundWinner: -1, matchWinner: -1,
    stats: { rounds: [], spells: {}, levelsBroken: 0, throws: 0 },
  };
  Object.defineProperty(s, 'hg', { value: new Float32Array(HG_N * HG_N), enumerable: false });   // 地面の高さの表
  Object.defineProperty(s, 'nav', { value: { t: -9, ver: -1, h: new Float32Array(NAV_N * NAV_N), bad: new Uint8Array(NAV_N * NAV_N), up: new Uint8Array(NAV_N * NAV_N) }, enumerable: false }); // CPUの道探し用
  for (const k of ALL_KEYS) s.stats.spells[k] = { casts: 0, hits: 0, dmg: 0, kills: 0 };
  const humans = opt.humans ?? [0];
  for (let i = 0; i < 4; i++) {
    s.ents.push({
      id: i, human: humans.includes(i), wins: 0,
      x: 0, z: 0, y: 0, vy: 0, vx: 0, vz: 0, kx: 0, kz: 0,
      face: 0, aim: 0, aimDist: 12, aimY: null, lockSlope: 0,
      hp: C.HP, mana: C.MANA, alive: true, fallT: 0,
      slots: [1, 1, 1], ult: 0, ultI: 0, ultKeys: null, ultEls: null, ultBuf: 0, spcCd: 0, lockT: 0, bt: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], idleT: 0, marked: false, beastT: 0, impCd: [0, 0, 0], impUp: [false, false, false], impNext: 0, ogreUp: false, // bt[属性] = その属性の自己強化の残り時間
      state: 'idle', stT: 0, spell: null, lockAim: null, chT: 0, pow: false, holdA: false, holdB: false,
      dodgeCd: 0, iframe: 0, slowT: 0, stunT: 0,
      dx: 0, dz: 0, lastHitBy: -1, lastHitT: -99, lastSpell: 'FF',
      castBuf: 0, bufS: false, dodgeBuf: 0, mvOx: 0, mvOz: 0, mvDone: true, hitFlash: 0, held: -1, holdT: 0, burnT: 0, burnBy: -1, burnTick: 0, burnKey: 'FW', orbitT: 0, rootT: 0, blindT: 0, poisT: 0, poisBy: -1, poisTick: 0, poisKey: 'aP', leechT: 0, leechBy: -1, leechTick: 0, healAcc: 0,
      kills: 0, dmgDealt: 0,
      bot: null,
    });
  }
  // 属性は試合前に3つ選ぶ(攻撃・移動・特殊。同じでもよい)。CPUはランダム
  const els = opt.els || {};
  for (const e of s.ents) {
    const g0 = els[e.id], g = Array.isArray(g0) && g0.length === 2 ? [g0[0], g0[1], g0[0]] : g0, ok = Array.isArray(g) && g.length === 3 && g.every((v) => v >= 1 && v <= NUM_EL);
    e.els = ok ? g.slice() : [1 + Math.floor(rnd(s) * NUM_EL), 1 + Math.floor(rnd(s) * NUM_EL), 1 + Math.floor(rnd(s) * NUM_EL)];
    Object.assign(e, skillsOf(e.els[0], e.els[1], e.els[2]));
    e.slots = e.els.slice();
  }
  startRound(s);
  return s;
}

function newBot(s, diff) {
  return { diff, tg: -1, retT: 0, strafe: 1, strafeT: 0, range: 12, castT: 0.6 + rnd(s) * 1.2, plan: null, waitT: 0, navT: 0, navTg: -1, nav: null, navQ: null, err: 0, seen: {}, stuckT: 0, detour: 0, holdT: 0, grab: -1, itT: 0, item: null };
}

// ---- 地形(高低差) ----
// 高台(平ら)と坂(一方向に上がる)を重ねたもの。0.25m刻みの表にして groundAt で引く。1つの場所に高さは1つ(橋の下はくぐれない)
const HG_N = 400, HG_O = 50;
function pieceH(t, x, z) {
  const ax = (x - t.x) / t.hw, az = (z - t.z) / t.hd;
  if (ax < -1 || ax > 1 || az < -1 || az > 1) return 0;
  if (!t.rx && !t.rz) return t.h;
  return t.h0 + (t.h - t.h0) * (ax * t.rx + az * t.rz + 1) / 2;
}
function rebuildHeights(s) {
  const g = s.hg; g.fill(0); s.terrVer = (s.terrVer || 0) + 1;
  for (const t of s.terr) {
    if (t.dead) continue;
    const i0 = Math.max(0, Math.floor((t.x - t.hw + HG_O) * 4)), i1 = Math.min(HG_N - 1, Math.ceil((t.x + t.hw + HG_O) * 4));
    const j0 = Math.max(0, Math.floor((t.z - t.hd + HG_O) * 4)), j1 = Math.min(HG_N - 1, Math.ceil((t.z + t.hd + HG_O) * 4));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const h = pieceH(t, (i + 0.5) / 4 - HG_O, (j + 0.5) / 4 - HG_O);
      if (h > g[j * HG_N + i]) g[j * HG_N + i] = h;
    }
  }
}
export function groundAt(s, x, z) {
  const i = Math.floor((x + HG_O) * 4), j = Math.floor((z + HG_O) * 4);
  return i < 0 || j < 0 || i >= HG_N || j >= HG_N ? 0 : s.hg[j * HG_N + i];
}
const hAt = groundAt;
// 動いたあとの後始末。高い段には上がれない: 中心が段に入るなら軸ごとに戻し、脇が段に触れるならそっと押し返す(坂の側面で挟まらないように)。
// 足場がなければ落ちる。戻り値: [段にぶつかったか, 着地の速さ]
function settle(s, o, r, px, pz, dt) {
  const lim = o.y + C.STEP_UP, q = r * 0.7, push = 2 * dt;
  let wall = false, land = 0;
  if (hAt(s, px, pz) <= lim) { // (前の位置がすでに段の中なら、止めずに上へ出す)
    if (hAt(s, o.x, o.z) > lim) {
      wall = true;
      if (hAt(s, o.x, pz) <= lim) o.z = pz; else if (hAt(s, px, o.z) <= lim) o.x = px; else { o.x = px; o.z = pz; }
    }
    if (hAt(s, o.x + q, o.z) > lim) { wall = wall || o.x > px; o.x = Math.min(o.x, px) - push; }
    else if (hAt(s, o.x - q, o.z) > lim) { wall = wall || o.x < px; o.x = Math.max(o.x, px) + push; }
    if (hAt(s, o.x, o.z + q) > lim) { wall = wall || o.z > pz; o.z = Math.min(o.z, pz) - push; }
    else if (hAt(s, o.x, o.z - q) > lim) { wall = wall || o.z < pz; o.z = Math.max(o.z, pz) + push; }
  }
  const g = hAt(s, o.x, o.z);
  if (o.y - g > 0.35 || o.vy !== 0) { // 空中
    o.vy -= C.GRAV * dt; o.y += o.vy * dt;
    if (o.y <= g) { o.y = g; land = -o.vy; o.vy = 0; }
  } else o.y = g;
  return [wall, land];
}
const propH = (p) => (p.kind === 'imp' ? 1.3 : FIXED[p.kind] ? 3.2 : 1.5); // 物体の背の高さ(当たり判定用)

// ---- ステージ: 浮島の立体の街。中央の高台、四隅の2段テラス、坂、低い植え込み。4人の出発点から見て同じ形 ----
function buildStage(s) {
  s.blocks.length = 0; s.props.length = 0; s.zones.length = 0; s.terr.length = 0; s.staffs.length = 0;
  const L = C.LVL;
  const T = (x, z, hw, hd, h, rx = 0, rz = 0, h0 = 0, kind = 'deck', keep = false) => s.terr.push({ id: s.nextId++, x, z, hw, hd, h, rx, rz, h0, kind, keep, dead: false });
  // 左右・上下・斜めの入れ替えで8つ(斜め線上の正方形は4つ)に写す
  const sym8 = (x, z, hw, hd, fn) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const sw of [false, true]) {
      if (sw && x === z && hw === hd) continue;
      fn(sw ? z * sx : x * sx, sw ? x * sz : z * sz, sw ? hd : hw, sw ? hw : hd, (vx, vz) => (sw ? [vz * sx, vx * sz] : [vx * sx, vz * sz]));
    }
  };
  // ---- 第13版: 魔法城の中(屋内)。人の背丈 約1.8m を基準に、現実に近い寸法で作る ----
  // 高さ: 床 0 / 祭壇・壇 1.1 / 隅の中二階 2.2 / 回廊・隅の塔 4.4(階は重ならない。回廊の下は歩けない) / 壁 7
  // 第15版: 城を広げた(一辺 約65m → 約92m)。もとの外壁の外に「外まわりの廊下」(幅 約11m)が一周し、その外を出口のない外壁が囲む
  // 広さ: 大広間 28m四方、アーチ(回廊の切れ目)3.8m、扉 3m、外壁の大扉 6m、部屋の奥行き 13m
  const G2 = L * 2, WALL = 7;
  // 大広間の中央: 祭壇(低い壇)。4方向に短い段
  T(0, 0, 3.5, 3.5, 1.1, 0, 0, 0, 'dais', true);
  for (const sg of [-1, 1]) { T(sg * 4.75, 0, 1.25, 1.6, 1.1, -sg, 0, 0, 'ramp'); T(0, sg * 4.75, 1.6, 1.25, 1.1, 0, -sg, 0, 'ramp'); }
  // 大広間を囲む回廊(高さ4.4m)。4辺の中央がアーチで切れていて、そこから外の部屋へ抜ける。切れ目は跳べば渡れる
  sym8(16, 16, 3, 3, (x, z, hw, hd) => T(x, z, hw, hd, G2, 0, 0, 0, 'gallery'));               // 四隅のかたまり
  sym8(7.45, 16.5, 5.55, 2.5, (x, z, hw, hd) => T(x, z, hw, hd, G2, 0, 0, 0, 'gallery'));      // 辺に沿う腕
  // 大広間から回廊へ上がる大階段(壁沿い。4.4m を 9m で上がる)
  sym8(8.5, 12.8, 4.5, 1.2, (x, z, hw, hd, v) => { const u = v(1, 0); T(x, z, hw, hd, G2, u[0], u[1], 0, 'ramp'); });
  // 外側の部屋から回廊へ上がる階段
  sym8(23.5, 17.8, 4.5, 1.2, (x, z, hw, hd, v) => { const u = v(-1, 0); T(x, z, hw, hd, G2, u[0], u[1], 0, 'ramp'); });
  // 内側の壁(もとの外壁)。4辺の中央の大扉(幅6m)と、その両わきの戸口(幅5m)から、外まわりの廊下へ抜ける
  sym8(9, 32.6, 6, 0.6, (x, z, hw, hd) => T(x, z, hw, hd, WALL, 0, 0, 0, 'iwall'));
  sym8(26.6, 32.6, 6.6, 0.6, (x, z, hw, hd) => T(x, z, hw, hd, WALL, 0, 0, 0, 'iwall'));
  // 外壁(厚さ1.2m・高さ7m)。切れ目がなく、城の外へは出られない
  sym8(22.9, 45.2, 22.9, 0.6, (x, z, hw, hd) => T(x, z, hw, hd, WALL, 0, 0, 0, 'wall', true));
  // 外まわりの廊下の四隅: 隅の塔(4.4m)と、廊下から上がる大階段(2方向)
  sym8(40.2, 40.2, 4.4, 4.4, (x, z, hw, hd) => T(x, z, hw, hd, G2, 0, 0, 0, 'gallery'));
  sym8(31.3, 42.4, 4.5, 1.4, (x, z, hw, hd, v) => { const u = v(1, 0); T(x, z, hw, hd, G2, u[0], u[1], 0, 'ramp'); });
  // 部屋を分ける壁(翼の間 と 隅の間 のあいだ)。扉の所(幅3m)は空けてあり、木の扉が立つ
  sym8(21.5, 9.5, 2.5, 0.5, (x, z, hw, hd) => T(x, z, hw, hd, WALL, 0, 0, 0, 'iwall'));
  sym8(29.5, 9.5, 2.5, 0.5, (x, z, hw, hd) => T(x, z, hw, hd, WALL, 0, 0, 0, 'iwall'));
  // 隅の間の奥: 中二階(2.2m)と、そこへ上がる段
  sym8(29, 29, 3, 3, (x, z, hw, hd) => T(x, z, hw, hd, L, 0, 0, 0, 'mezz'));
  sym8(23.5, 30.6, 2.5, 1.2, (x, z, hw, hd, v) => { const u = v(1, 0); T(x, z, hw, hd, L, u[0], u[1], 0, 'ramp'); });
  // 翼の間: 回廊の壁ぎわの壇(1.1m。跳べば乗れる)
  sym8(21, 6.5, 2, 1.5, (x, z, hw, hd) => T(x, z, hw, hd, 1.1, 0, 0, 0, 'dais'));
  // 第21版: 外まわりの廊下を壁で区切る(幅3.4mの戸口つき)。見通しを短くして、部屋ごとの戦いにする
  sym8(24.8, 35.7, 0.5, 2.5, (x, z, hw, hd) => T(x, z, hw, hd, WALL, 0, 0, 0, 'iwall'));
  sym8(24.8, 43.1, 0.5, 1.5, (x, z, hw, hd) => T(x, z, hw, hd, WALL, 0, 0, 0, 'iwall'));
  rebuildHeights(s);
  const B = (x, z, hw, hd, levels, kind) => s.blocks.push({ id: s.nextId++, x, z, hw, hd, levels, maxLevels: levels, hp: levels * C.LEVEL_HP, kind, y0: hAt(s, x, z), dead: false });
  B(0, 0, 1.1, 1.1, 2, 'crystal');                                                         // 祭壇の大結晶
  sym8(8.5, 8.5, 0.9, 0.9, (x, z, hw, hd) => B(x, z, hw, hd, 2, 'pillar'));               // 大広間の柱
  sym8(25.5, 9.5, 1.5, 0.5, (x, z, hw, hd) => B(x, z, hw, hd, 1, 'door'));                // 木の扉(壊せば通れる)
  sym8(26.5, 22.5, 2.0, 0.5, (x, z, hw, hd) => B(x, z, hw, hd, 1, 'shelf'));              // 隅の間の本棚
  sym8(14.5, 26, 0.5, 2.5, (x, z, hw, hd) => B(x, z, hw, hd, 1, 'shelf'));
  sym8(30.5, 6.5, 0.8, 0.8, (x, z, hw, hd) => B(x, z, hw, hd, 1, 'statue'));              // 翼の間の石像
  sym8(6, 10, 0, 1, (x, z) => addProp(s, 'crate', x, z, -1, true));
  sym8(30, 12.5, 0, 1, (x, z) => addProp(s, 'crate', x, z, -1, true));
  sym8(21, 21, 0, 0, (x, z) => addProp(s, 'barrel', x, z, -1, true));
  // 外まわりの廊下: 柱、本棚、石像、木箱
  sym8(12, 38.9, 0.9, 0.9, (x, z, hw, hd) => B(x, z, hw, hd, 2, 'pillar'));
  sym8(22, 38.9, 0.9, 0.9, (x, z, hw, hd) => B(x, z, hw, hd, 2, 'pillar'));
  sym8(17, 43.9, 2.5, 0.5, (x, z, hw, hd) => B(x, z, hw, hd, 1, 'shelf'));
  sym8(5, 43.4, 0.8, 0.8, (x, z, hw, hd) => B(x, z, hw, hd, 1, 'statue'));
  sym8(8, 36, 0, 1, (x, z) => addProp(s, 'crate', x, z, -1, true));
  // アイテム: 体力の薬(隅の間の中二階)、魔力の結晶(大広間と、外まわりの廊下の4辺の中央)、必殺技の星(回廊の四隅と、隅の塔の上)
  s.items.length = 0;
  const I = (type, x, z) => s.items.push({ id: s.nextId++, type, x, z, y: hAt(s, x, z), t: ITEMS[type].first });
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { I('mana', sx * 10.5, sz * 10.5); I('mana', sx * 39, sz * 39); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { I('hp', sx * 29, sz * 29); I('ult', sx * 16, sz * 16); I('ult', sx * 40.2, sz * 40.2); }
}

// アイテム: 触れると取れる(満タンなら取らない)。取られたものは、しばらくするとまた出る
function updateItems(s) {
  for (const it of s.items) {
    if (it.t > 0) { it.t -= C.DT; if (it.t <= 0) { it.t = 0; s.events.push({ t: 'itemUp', iid: it.id, type: it.type, x: it.x, z: it.z, y: it.y }); } continue; }
    for (const e of s.ents) {
      if (!e.alive || hyp(e.x - it.x, e.z - it.z) > C.ITEM_R || Math.abs(e.y - it.y) > 1.6) continue;
      const d = ITEMS[it.type];
      if (it.type === 'hp') { if (e.hp >= C.HP) continue; heal(s, e, d.amt); }
      else if (it.type === 'mana') { if (e.mana >= C.MANA - 1) continue; e.mana = Math.min(C.MANA, e.mana + d.amt); }
      else { if (e.ult >= C.ULT_MAX) continue; e.ult = Math.min(C.ULT_MAX, e.ult + d.amt); }
      it.t = d.respawn; s.events.push({ t: 'item', iid: it.id, type: it.type, id: e.id, x: it.x, z: it.z, y: it.y, amt: d.amt });
      break;
    }
  }
}

function startRound(s) {
  s.round++;
  s.phase = 'countdown'; s.phaseT = C.COUNTDOWN; s.fightT = 0;
  s.arenaR = C.ARENA_R; s.safeR = C.ARENA_R + 4; s.safeT = 0;
  s.projs.length = 0; s.meteors.length = 0; s.rends.length = 0;
  s.roundWinner = -1;
  buildStage(s);
  const rot = Math.floor(rnd(s) * 4) * Math.PI / 2;
  for (const e of s.ents) {
    const a = rot + e.id * Math.PI / 2 + Math.PI / 4; // 第21版: 4つの隅の間から、ばらばらに始まる
    e.x = Math.cos(a) * C.SPAWN_R; e.z = Math.sin(a) * C.SPAWN_R; e.y = hAt(s, e.x, e.z); e.vy = 0; e.aimY = null;
    e.vx = e.vz = e.kx = e.kz = 0;
    e.face = e.aim = a + Math.PI; e.aimDist = 12;
    e.hp = C.HP; e.mana = C.MANA; e.alive = true; e.fallT = 0;
    e.state = 'idle'; e.stT = 0; e.spell = null; e.lockAim = null; e.chT = 0; e.pow = false;
    e.dodgeCd = 0; e.iframe = 0; e.slowT = 0; e.stunT = 0; e.jumpBuf = 0; e.outT = 0; e.pickCd = 0;
    e.slots = e.els.slice(); Object.assign(e, skillsOf(e.els[0], e.els[1], e.els[2])); // 杖は毎ラウンド、自分のものに戻る
    e.bt.fill(0); e.idleT = -C.IDLE_GRACE; e.marked = false; e.beastT = 0; // 始まってすぐは相手が遠いので、IDLE_GRACE 秒ぶん猶予をつける e.impCd.fill(0); e.impUp.fill(false); e.impNext = 0; e.ogreUp = false; e.spcCd = 0; e.lockT = 0; e.ultKeys = null; e.ultBuf = 0; // 必殺技のゲージ(e.ult)は持ち越す
    e.lastHitBy = -1; e.lastHitT = -99; e.castBuf = 0; e.dodgeBuf = 0; e.hitFlash = 0; e.held = -1; e.holdT = 0; e.burnT = 0; e.orbitT = 0; e.rootT = 0; e.blindT = 0; e.poisT = 0; e.leechT = 0; e.healAcc = 0;
    e.bot = newBot(s, e.human ? 'hard' : s.diff);
  }
  s.events.push({ t: 'round', round: s.round });
}

// 安全な範囲の半径(時間で決まる)。外にいると継続ダメージ
export function safeRadiusAt(fightT) {
  const R0 = C.ARENA_R + 4, k = clamp((fightT - C.SHRINK_START) / (C.SHRINK_END - C.SHRINK_START), 0, 1);
  if (fightT > C.FINAL_START) return C.SAFE_MIN + (C.SAFE_END - C.SAFE_MIN) * clamp((fightT - C.FINAL_START) / (C.FINAL_END - C.FINAL_START), 0, 1); // 長引いたら、さらに縮めて決着を
  return R0 + (C.SAFE_MIN - R0) * k;
}
export const arenaRadiusAt = safeRadiusAt; // (古い名前)

// ---- 形の判定 ----
function rayCircle(ox, oz, dx, dz, cx, cz, r) {
  const fx = cx - ox, fz = cz - oz;
  const t = fx * dx + fz * dz;
  if (t < 0) return (fx * fx + fz * fz < r * r) ? 0 : null;
  const px = fx - dx * t, pz = fz - dz * t;
  const d2 = px * px + pz * pz;
  if (d2 > r * r) return null;
  return Math.max(0, t - Math.sqrt(r * r - d2));
}
function rayBlock(ox, oz, dx, dz, b, pad) {
  const x0 = b.x - b.hw - pad, x1 = b.x + b.hw + pad, z0 = b.z - b.hd - pad, z1 = b.z + b.hd + pad;
  let tmin = 0, tmax = 1e9;
  if (Math.abs(dx) < 1e-9) { if (ox < x0 || ox > x1) return null; }
  else { let t1 = (x0 - ox) / dx, t2 = (x1 - ox) / dx; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); }
  if (Math.abs(dz) < 1e-9) { if (oz < z0 || oz > z1) return null; }
  else { let t1 = (z0 - oz) / dz, t2 = (z1 - oz) / dz; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); }
  return tmin <= tmax ? tmin : null;
}
function blockDist(b, x, z) {
  const cx = clamp(x, b.x - b.hw, b.x + b.hw), cz = clamp(z, b.z - b.hd, b.z + b.hd);
  return hyp(x - cx, z - cz);
}
// 円をブロックの外へ押し出す。押し出した向き(法線)を返す
function pushOutBlock(o, r, b) {
  const cx = clamp(o.x, b.x - b.hw, b.x + b.hw), cz = clamp(o.z, b.z - b.hd, b.z + b.hd);
  const dx = o.x - cx, dz = o.z - cz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-9) { const d = Math.sqrt(d2); o.x = cx + dx / d * r; o.z = cz + dz / d * r; return [dx / d, dz / d]; }
  const px = b.hw - Math.abs(o.x - b.x), pz = b.hd - Math.abs(o.z - b.z);
  if (px < pz) { const sg = o.x >= b.x ? 1 : -1; o.x = b.x + sg * (b.hw + r); return [sg, 0]; }
  const sg = o.z >= b.z ? 1 : -1; o.z = b.z + sg * (b.hd + r); return [0, sg];
}
// 視線が通るか。y0, y1(足もとの高さ)を渡すと、地形と建物の高さも見る
export function losBlocked(s, x0, z0, x1, z1, y0, y1) {
  const dx = x1 - x0, dz = z1 - z0, d = hyp(dx, dz) || 1e-6, three = y0 !== undefined;
  for (const b of s.blocks) {
    if (b.dead) continue;
    const t = rayBlock(x0, z0, dx / d, dz / d, b, 0.3);
    if (t !== null && t < d && (!three || y0 + 1.3 + (y1 - y0) * t / d < b.y0 + b.levels * C.LEVEL_H)) return true;
  }
  if (three) for (let t = 0.8; t < d - 0.5; t += 0.6) { if (y0 + 1.3 + (y1 - y0) * t / d < hAt(s, x0 + dx / d * t, z0 + dz / d * t) + 0.05) return true; }
  return false;
}

// ---- 物体 ----
function addProp(s, kind, x, z, owner, quiet) {
  const K = PROP[kind];
  let live = 0; for (const q of s.props) if (!q.dead) live++;
  if (live >= C.MAX_PROPS) { // 多すぎたら古いがれきから消す
    const old = s.props.find((q) => !q.dead && (q.kind === 'rubble' || q.kind === 'chunk' || q.kind === 'crate') && q.heldBy < 0);
    if (!old) return null;
    old.dead = true; s.events.push({ t: 'propBreak', pid: old.id, kind: old.kind, x: old.x, z: old.z, quiet: true });
  }
  const p = { id: s.nextId++, kind, x, z, y: hAt(s, x, z), vy: 0, fly: false, vx: 0, vz: 0, r: K.r, hp: K.hp, mass: K.mass, life: K.life, owner, thrownBy: -1, thrownT: 0, hot: false, heldBy: -1, spell: 'LE', t: 0, face: 0, cd: 0.6, wind: 0, stuckT: 0, dead: false, orbit: -1, orbA: 0, lastBy: -1 };
  s.props.push(p);
  if (!quiet) s.events.push({ t: 'prop', pid: p.id, kind, x, z, owner });
  return p;
}
function release(s, e) {
  if (e.held < 0) return null;
  const p = s.props.find((q) => q.id === e.held);
  e.held = -1; e.holdT = 0;
  if (p) p.heldBy = -1;
  return p || null;
}
// つかむ相手: 狙った場所にいちばん近い物体
export function grabTarget(s, e) {
  const sp = SPELLS.LE, d = clamp(e.aimDist, 2.5, sp.range), ax = e.x + Math.cos(e.aim) * d, az = e.z + Math.sin(e.aim) * d;
  let best = null, bd = sp.reach;
  for (const p of s.props) {
    if (p.dead || p.heldBy >= 0 || p.orbit >= 0) continue;
    const dd = hyp(p.x - ax, p.z - az) - p.r * 0.5;
    if (dd < bd) { bd = dd; best = p; }
  }
  return best;
}

// ---- 建物 ----
function hitBlock(s, b, dmg, hx, hz) {
  if (b.dead || dmg <= 0 || s.phase !== 'fight') return;
  b.hp -= dmg;
  const lv = Math.max(0, Math.ceil(b.hp / C.LEVEL_HP));
  if (lv >= b.levels) { s.events.push({ t: 'blockHit', bid: b.id, x: hx, z: hz }); return; }
  const lost = b.levels - lv; b.levels = lv; s.stats.levelsBroken += lost;
  if (lv === 0) b.dead = true;
  s.events.push({ t: 'blockBreak', bid: b.id, x: b.x, z: b.z, hw: b.hw, hd: b.hd, levels: lv, lost, hx, hz, kind: b.kind });
  // がれきが残る(投げられる)
  for (let i = 0; i < lost; i++) {
    const a = rnd(s) * 6.283, ex = Math.cos(a), ez = Math.sin(a);
    const p = addProp(s, 'rubble', b.x + ex * (b.hw + 0.9), b.z + ez * (b.hd + 0.9), -1, false);
    if (p) { p.vx = ex * (3 + rnd(s) * 4); p.vz = ez * (3 + rnd(s) * 4); }
  }
}

// ---- ダメージ ----
function hurt(s, tg, by, dmg, dirx, dirz, kb, spell, opt) {
  if (!tg.alive || s.phase !== 'fight') return false;
  if (opt && opt.dot) { // じわじわ効くダメージ(のけぞり・止めなし)
    tg.hp -= dmg; const sr = s.ents[by];
    if (sr && sr !== tg) { sr.dmgDealt += dmg; tg.lastHitBy = by; tg.lastHitT = s.time; tg.lastSpell = spell; sr.ult = Math.min(C.ULT_MAX, sr.ult + dmg * C.ULT_DEAL); }
    tg.ult = Math.min(C.ULT_MAX, tg.ult + dmg * C.ULT_TAKE);
    const sd = s.stats.spells[spell]; if (sd) sd.dmg += dmg;
    s.events.push({ t: 'dot', id: tg.id, by, dmg, spell, x: tg.x, z: tg.z });
    if (tg.hp <= 0) kill(s, tg, by, 'hp', spell);
    return true;
  }
  if (tg.iframe > 0) { s.events.push({ t: 'evade', id: tg.id, x: tg.x, z: tg.z }); return false; }
  const src = s.ents[by];
  if (src && src !== tg && src.bt[1] > 0) { dmg *= 1.3; tg.burnT = Math.max(tg.burnT, 1.5); tg.burnBy = by; tg.burnKey = spell; } // 焔纏い
  if (src && src !== tg && src.bt[10] > 0) { dmg *= 1.2; tg.poisT = Math.max(tg.poisT, SPELLS.sS.pois); tg.poisBy = by; tg.poisKey = spell; } // 刃の構え: 裂傷
  if (tg.beastT > 0) { dmg *= 0.6; kb *= 0.5; }                                                                                     // 獣化: 打たれ強い
  const armor = tg.bt[4] > 0; if (armor) { dmg *= 0.5; kb *= 0.2; }                                                                 // 岩鎧
  dmg = Math.round(dmg);
  tg.hp -= dmg;
  if (src && src !== tg) src.ult = Math.min(C.ULT_MAX, src.ult + dmg * C.ULT_DEAL);
  tg.ult = Math.min(C.ULT_MAX, tg.ult + dmg * C.ULT_TAKE);
  const scale = 1 + (1 - clamp(tg.hp, 0, C.HP) / C.HP) * C.KB_HP_SCALE;
  const l = hyp(dirx, dirz) || 1;
  tg.kx += dirx / l * kb * scale; tg.kz += dirz / l * kb * scale;
  if (by >= 0) { tg.lastHitBy = by; tg.lastHitT = s.time; tg.lastSpell = spell; }
  tg.hitFlash = 0.18;
  if (opt && opt.slow && spell === 'aI' && tg.slowT > 0.3 && s.time - (tg.frzAt || -9) > 4) { tg.frzAt = s.time; tg.stunT = Math.max(tg.stunT, 0.6); s.events.push({ t: 'freeze', id: tg.id, x: tg.x, z: tg.z, y: tg.y }); } // 氷槍: 足が鈍っている相手にもう一度当てると、一瞬凍りつく(4秒に1回まで)
  if (opt && opt.slow) tg.slowT = Math.max(tg.slowT, opt.slow);
  if (opt && opt.stun) tg.stunT = Math.max(tg.stunT, opt.stun);
  if (opt && opt.burn) { tg.burnT = Math.max(tg.burnT, opt.burn); tg.burnBy = by; tg.burnKey = spell; }
  if (opt && opt.root) tg.rootT = Math.max(tg.rootT, opt.root);
  if (opt && opt.pois) { tg.poisT = Math.max(tg.poisT, opt.pois); tg.poisBy = by; tg.poisKey = spell; }
  if (opt && opt.leech) { tg.leechT = Math.max(tg.leechT, opt.leech); tg.leechBy = by; }
  if (opt && opt.manaBurn) tg.mana = Math.max(0, tg.mana - opt.manaBurn);
  if (opt && opt.drain && src && src !== tg) heal(s, src, dmg * opt.drain);
  const heavy = dmg >= 14 || Math.abs(kb) >= 12 || (opt && opt.stun);
  if ((tg.state === 'windup' || tg.state === 'charge') && heavy && !armor) { // 重い一撃を受けると、構えも溜めも崩れる
    tg.state = 'idle'; tg.stT = 0; tg.spell = null; tg.pow = false; tg.chT = 0;
    s.events.push({ t: 'interrupt', id: tg.id });
  }
  if (tg.held >= 0 && heavy && !armor) { const p = release(s, tg); if (p) s.events.push({ t: 'drop', id: tg.id, pid: p.id }); }
  if (src && src !== tg) { src.dmgDealt += dmg; if (dmg > 0) { src.idleT = 0; tg.idleT = 0; } } // 相手とのダメージのやり取り = 戦っている(じわじわ効くダメージは数えない)
  const st = s.stats.spells[spell]; if (st) { st.hits++; st.dmg += dmg; }
  const lethal = tg.hp <= 0;
  s.events.push({ t: 'hit', id: tg.id, by, dmg, spell, x: tg.x, z: tg.z, kb: kb * scale, tier: opt && opt.pow ? opt.tier : SPELLS[spell].tier, lethal, pow: !!(opt && opt.pow), ult: !!(opt && opt.pow && spell[0] !== 'a') });
  if (lethal) kill(s, tg, by, 'hp', spell);
  return true;
}

function heal(s, e, amt) {
  if (!e.alive || amt <= 0 || e.hp >= C.HP) return;
  e.hp = Math.min(C.HP, e.hp + amt); e.healAcc += amt;
  if (e.healAcc >= 3) { s.events.push({ t: 'heal', id: e.id, amt: Math.round(e.healAcc), x: e.x, z: e.z }); e.healAcc = 0; }
}

function kill(s, e, by, how, spell) {
  if (e.beastT > 0) { e.beastT = 0; Object.assign(e, skillsOf(e.slots[0], e.slots[1], e.slots[2])); s.events.push({ t: 'beast', id: e.id, on: false, x: e.x, z: e.z, y: e.y }); }
  if (!e.alive) return;
  { const k = s.ents[by]; if (k && k !== e && k.alive) { heal(s, k, C.KILL_HEAL); k.mana = Math.min(C.MANA, k.mana + C.KILL_MANA); k.ult = Math.min(C.ULT_MAX, k.ult + C.KILL_ULT); k.idleT = 0; s.events.push({ t: 'killGain', id: k.id, x: k.x, z: k.z, y: k.y }); } } // 撃破のごほうび: 体力・魔力・必殺技のゲージ
  e.alive = false; e.hp = Math.min(e.hp, 0); e.state = 'idle'; e.spell = null; e.pow = false; e.chT = 0;
  release(s, e);
  if (how === 'ring') e.fallT = 1e-4;
  else { // 倒れた場所に杖が残る(持っていた属性2つ)。拾うと、その杖の技に持ち替えられる
    const st = { id: s.nextId++, x: e.x, z: e.z, y: hAt(s, e.x, e.z), els: e.slots.slice(), from: e.id };
    s.staffs.push(st); s.events.push({ t: 'staffDrop', sid: st.id, id: e.id, x: st.x, z: st.z, y: st.y, els: st.els.slice() });
  }
  const src = s.ents[by];
  if (src && src !== e) { src.kills++; if (spell && s.stats.spells[spell]) s.stats.spells[spell].kills++; }
  s.events.push({ t: 'death', id: e.id, by: src && src !== e ? by : -1, how, spell: spell || null, x: e.x, z: e.z });
}

function aoe(s, x, z, r, dmgMax, kb, by, spell, skipId, sdmg, skipBlock, opt, y) {
  if (y === undefined) y = hAt(s, x, z);
  const tol = Math.max(1.8, r * 0.55); // 上下に届く幅。1段(2.2m)違えば、小さな爆発は届かない
  for (const e of s.ents) {
    if (!e.alive || e.id === by || e.id === skipId || Math.abs(e.y - y) > tol) continue;
    const dx = e.x - x, dz = e.z - z, d = hyp(dx, dz);
    if (d > r + C.RADIUS) continue;
    const f = 1 - 0.5 * clamp(d / r, 0, 1);
    hurt(s, e, by, dmgMax * f, d > 0.01 ? dx : 1, d > 0.01 ? dz : 0, kb * f, spell, opt);
  }
  for (const p of s.props) {
    if (p.dead || Math.abs(p.y - y) > tol) continue;
    const dx = p.x - x, dz = p.z - z, d = hyp(dx, dz);
    if (d > r + p.r) continue;
    const f = 1 - 0.5 * clamp(d / r, 0, 1);
    p.hp -= dmgMax * f; p.lastBy = by;
    if (p.heldBy < 0 && p.orbit < 0 && d > 0.05) { // 爆風で物体が飛ぶ
      const imp = kb * f * 1.3 / p.mass; p.vx += dx / d * imp; p.vz += dz / d * imp;
      if (hyp(p.vx, p.vz) > 9) { p.hot = true; p.thrownBy = by; p.thrownT = 1; p.spell = spell; }
    }
  }
  if (sdmg) for (const b of s.blocks) {
    if (b.dead || b.id === skipBlock || y > b.y0 + b.levels * C.LEVEL_H + 1 || y < b.y0 - tol) continue;
    const d = blockDist(b, x, z); if (d > r) continue;
    hitBlock(s, b, sdmg * (1 - 0.5 * d / r), x, z);
  }
}

// いちばん近い、手の届く杖(なければ null)
export function staffNear(s, e) {
  let best = null, bd = C.PICK_R;
  for (const st of s.staffs) { const d = hyp(st.x - e.x, st.z - e.z); if (d < bd && Math.abs(st.y - e.y) < 1.8) { bd = d; best = st; } }
  return best;
}

// ---- 魔法の発動 ----
function letFly(s, e) { if (e.spell === e.atk) e.bt[7] = 0; fire(s, e); e.state = 'recover'; e.stT = defOf(e.spell, e.pow).recover * (e.bt[3] > 0 ? 0.7 : 1); e.pow = false; e.chT = 0; }
function fire(s, e) {
  const sp = defOf(e.spell, e.pow), n0 = [s.projs.length, s.meteors.length, s.zones.length, s.props.length];
  e.mana = Math.max(0, e.mana - sp.cost);
  s.stats.spells[sp.key].casts++;
  const a = e.lockAim ?? e.aim, cx = Math.cos(a), cz = Math.sin(a), m = e.lockAim != null ? e.lockSlope : slopeTo(s, e, a);
  s.events.push({ t: 'cast', id: e.id, spell: sp.key, x: e.x, z: e.z, y: e.y, ang: a, pow: !!sp.pow, ult: e.state === 'ult' });
  if (sp.kind === 'proj') {
    s.projs.push({ id: s.nextId++, spell: sp.key, owner: e.id, x: e.x + cx * 1.1, z: e.z + cz * 1.1, y: e.y + 1.25 + m * 1.1, vy: m * sp.speed, vx: cx * sp.speed, vz: cz * sp.speed, r: sp.r, life: sp.life });
  } else if (sp.kind === 'fan') { // 扇状に並べて撃つ
    for (let i = 0; i < sp.n; i++) {
      const b = a + (i / (sp.n - 1) - 0.5) * sp.spread, bx = Math.cos(b), bz = Math.sin(b);
      s.projs.push({ id: s.nextId++, spell: sp.key, owner: e.id, x: e.x + bx * 1.1, z: e.z + bz * 1.1, y: e.y + 1.25 + m * 1.1, vy: m * sp.speed, vx: bx * sp.speed, vz: bz * sp.speed, r: sp.r, life: sp.life });
    }
  } else if (sp.kind === 'beam') {
    fireBeam(s, e, sp, cx, cz, m);
  } else if (sp.kind === 'rend') {
    e.rendN = (e.rendN || 0) + 1; const ang = a + [0, 0.42, -0.42][(e.rendN - 1) % 3]; // 続けて出すと、角度を変えて重ねる
    const rd = { id: s.nextId++, owner: e.id, spell: sp.key, pow: !!sp.pow, x: e.x, z: e.z, y: e.y, ang, len: sp.len, w: sp.w, t: sp.delay };
    s.rends.push(rd); s.events.push({ t: 'rend', rid: rd.id, id: e.id, x: rd.x, z: rd.z, y: rd.y, ang, len: rd.len, w: rd.w, delay: rd.t, spell: sp.key, pow: rd.pow });
  } else if (sp.kind === 'cone') {
    fireCone(s, e, sp, a, cx, cz);
  } else if (sp.kind === 'meteor') {
    const d = clamp(e.aimDist, sp.minR, sp.maxR), n = sp.n || 1;
    for (let i = 0; i < n; i++) { // 隕石群は狙った場所のまわりに、少しずつずらして落とす
      const oa = a + 0.5 + i / n * 6.283, off = n > 1 ? sp.spread : 0, t = sp.delay + i * (sp.stagger || 0);
      const mt = { id: s.nextId++, owner: e.id, spell: sp.key, x: e.x + cx * d + Math.cos(oa) * off, z: e.z + cz * d + Math.sin(oa) * off, y: 0, r: sp.r, t, total: t };
      mt.y = hAt(s, mt.x, mt.z); s.meteors.push(mt);
      s.events.push({ t: 'meteorMark', mid: mt.id, x: mt.x, z: mt.z, y: mt.y, r: mt.r, delay: mt.t, owner: e.id, spell: sp.key, pow: !!sp.pow });
    }
  } else if (sp.kind === 'wall') {
    const px = -cz, pz = cx;
    for (let i = 0; i < sp.n; i++) {
      const o = (i - (sp.n - 1) / 2) * sp.gap;
      addProp(s, 'pillar', e.x + cx * sp.dist + px * o, e.z + cz * sp.dist + pz * o, e.id);
    }
  } else if (sp.kind === 'summon') {
    // 魔物の呼び出し(第23版)
    //  使い魔(攻撃): 3つの枠(色ちがい)。空いている枠に1体ずつ出す。時間がたつか倒されると消え、その枠は消えてから待ち時間に入る。呼びなおしはない(第24版)
    //  大獣(特殊): 1体。時間がたつか倒されると消え、消えてから待ち時間。出ている間は呼べない
    //  必殺技の中の群れ・大獣は別枠で、数秒で消える
    const pet = e.state !== 'ult' && (sp.key === 'aB' || sp.key === 'sB');
    const cnt = sp.n ? sp.n : sp.max && sp.pow ? 2 : 1; let p = null, made = 0; // 群れは横に並べて出す。使い魔は溜めると2体
    for (let i = 0; i < cnt; i++) {
      const o = (i - (cnt - 1) / 2) * 1.3, px = e.x + cx * sp.dist - cz * o, pz = e.z + cz * sp.dist + cx * o;
      let slot = -1, hp = 0;
      if (pet && sp.key === 'aB') {
        const live = [0, 1, 2].map((k) => s.props.find((q) => !q.dead && q.hp > 0 && q.kind === 'imp' && q.owner === e.id && q.slot === k));
        slot = [0, 1, 2].find((k) => !live[k] && e.impCd[k] <= 0) ?? -1;
        if (slot < 0) break; // 空いている枠がない(出ているか、待ち時間): 出せない。呼びなおしはしない
      } else if (pet) { if (s.props.some((q) => !q.dead && q.hp > 0 && q.kind === 'ogre' && q.owner === e.id && q.pet)) break; } // 大獣が出ている間は呼べない
      else if (sp.one) for (const q of s.props) if (q.kind === sp.prop && q.owner === e.id) q.hp = 0; // 1人1体
      p = addProp(s, sp.prop, px, pz, e.id);
      if (!p) break;
      p.face = a; p.el = sp.el || 0; p.slot = slot; p.pet = pet; p.fresh = true; made++;
      if (hp > 0) p.hp = hp;
      if (!pet && MON[sp.prop] && sp.prop !== 'golem') p.life = 7;
      if (cnt > 1 && sp.n) p.pow = true;
    }
    for (const q of s.props) q.fresh = false;
    if (pet && !made) { e.mana = Math.min(C.MANA, e.mana + sp.cost); s.events.push({ t: 'nomana', id: e.id, cd: true }); } // 使い魔が3体とも待ち時間: 出せない(魔力は戻す)
    if (p && sp.launch) { // 岩石転がし: 出した岩がそのまま前へ転がる(止まったあとは壁として残る)
      p.vx = cx * sp.launch; p.vz = cz * sp.launch; p.hot = true; p.thrownBy = e.id; p.thrownT = 0; p.spell = sp.key;
      s.events.push({ t: 'shove', pid: p.id, by: e.id, x: p.x, z: p.z });
    }
  } else if (sp.kind === 'wave') {
    s.projs.push({ id: s.nextId++, spell: sp.key, owner: e.id, x: e.x + cx * 1.2, z: e.z + cz * 1.2, y: e.y + 1, gy: e.y, vy: 0, vx: cx * sp.speed, vz: cz * sp.speed, r: sp.r, life: sp.life, hit: {} });
  } else if (sp.kind === 'zone') {
    const d = clamp(e.aimDist, sp.minR, sp.maxR);
    addZone(s, sp.zone, e.x + cx * d, e.z + cz * d, sp.r, sp.dur, e.id, 0, 0);
  } else if (sp.kind === 'tornado') {
    addZone(s, 'tornado', e.x + cx * 2.6, e.z + cz * 2.6, sp.r, sp.dur, e.id, cx * sp.speed, cz * sp.speed);
  } else if (sp.kind === 'orbit') {
    startOrbit(s, e, sp);
  } else if (sp.kind === 'nova') { // 自分のまわり全部
    s.events.push({ t: 'nova', id: e.id, x: e.x, z: e.z, r: sp.r, spell: sp.key });
    aoe(s, e.x, e.z, sp.r, sp.dmg, sp.kb, e.id, sp.key, -1, 0, -1, sp, e.y);
    if (sp.cd && e.state !== 'ult') e.spcCd = sp.cd;
  } else if (sp.kind === 'telek') {
    telek(s, e, sp, cx, cz);
  } else if (sp.kind === 'cage') { // 狙った場所(近くに相手がいればその相手)を柱の輪で囲む
    const d = clamp(e.aimDist, sp.minR, sp.maxR); let tx = e.x + cx * d, tz = e.z + cz * d, bd = 3.2;
    for (const o of s.ents) { if (!o.alive || o.id === e.id) continue; const dd = hyp(o.x - tx, o.z - tz); if (dd < bd) { bd = dd; tx = o.x; tz = o.z; } }
    for (let i = 0; i < sp.n; i++) { const ra = i / sp.n * 6.283; addProp(s, sp.prop, tx + Math.cos(ra) * sp.ringR, tz + Math.sin(ra) * sp.ringR, e.id); }
    s.events.push({ t: 'cage', id: e.id, x: tx, z: tz, r: sp.ringR });
    aoe(s, tx, tz, sp.ringR - 0.6, sp.dmg, sp.kb, e.id, sp.key, -1, 0, -1, sp); // 中にいた相手は影に足を取られる
  } else if (sp.kind === 'buff') { // 自己強化
    e.bt[sp.el] = sp.dur; e.spcCd = sp.cd;
    if (sp.el === 8) { e.burnT = 0; e.poisT = 0; e.leechT = 0; }
    s.events.push({ t: 'buff', id: e.id, el: sp.el, dur: sp.dur, spell: sp.key, x: e.x, z: e.z, y: e.y });
  } else if (sp.kind === 'curse') { // 重圧: まわりの相手を重くする(ダメージなし)
    e.spcCd = sp.cd; const hit = [];
    for (const o of s.ents) {
      if (!o.alive || o.id === e.id || o.iframe > 0 || hyp(o.x - e.x, o.z - e.z) > sp.r || Math.abs(o.y - e.y) > 6) continue;
      o.slowT = Math.max(o.slowT, sp.slow); o.lockT = Math.max(o.lockT, sp.lock); o.bt[5] = 0;
      if (o.y - hAt(s, o.x, o.z) > 0.3) o.vy = Math.min(o.vy, -22);
      hit.push(o.id); s.stats.spells[sp.key].hits++;
    }
    s.events.push({ t: 'curse', id: e.id, x: e.x, z: e.z, y: e.y, r: sp.r, spell: sp.key, hit });
  } else if (sp.kind === 'grab') {
    let p = grabTarget(s, e);
    if (!p) { p = addProp(s, 'chunk', e.x + cx * 1.9, e.z + cz * 1.9, e.id); if (p) s.events.push({ t: 'rip', id: e.id, x: p.x, z: p.z }); }
    if (p) {
      p.heldBy = e.id; p.hot = false; p.vx = p.vz = 0; p.thrownBy = -1;
      e.held = p.id; e.holdT = C.HOLD_TIME;
      s.events.push({ t: 'grab', id: e.id, pid: p.id, kind: p.kind });
    }
  }
  if (sp.pow) { // 強化技から生まれたものに印をつける(当たり方と見た目が変わる)
    for (let i = n0[0]; i < s.projs.length; i++) s.projs[i].pow = true;
    for (let i = n0[1]; i < s.meteors.length; i++) s.meteors[i].pow = true;
    for (let i = n0[2]; i < s.zones.length; i++) s.zones[i].pow = true;
    for (let i = n0[3]; i < s.props.length; i++) s.props[i].pow = true;
  }
}

// 狙った点の高さ(入力にあればそれ、なければその場所の地面+1.1)と、そこへ向かう傾き(水平1mあたりの上下)
function slopeTo(s, e, a) {
  const d = clamp(e.aimDist, 3, 40), ty = e.aimY != null ? e.aimY : hAt(s, e.x + Math.cos(a) * d, e.z + Math.sin(a) * d) + 1.1;
  return clamp((ty - (e.y + 1.25)) / d, -0.8, 0.8);
}

function addZone(s, type, x, z, r, dur, owner, vx, vz) {
  const zn = { id: s.nextId++, type, x, z, y: hAt(s, x, z), r, t: dur, total: dur, owner, vx, vz, tick: 0, n: 0, seen: {}, dead: false };
  s.zones.push(zn);
  s.events.push({ t: 'zone', zid: zn.id, type, x, z, y: zn.y, r, dur, owner });
}

// 迅雷(移動): 一瞬で移動し、通り道の相手を痺れさせる。建物の手前で止まる
function doBlink(s, e, sp, cx, cz) {
  let d = sp.dist;
  for (const b of s.blocks) { if (b.dead) continue; const t = rayBlock(e.x, e.z, cx, cz, b, C.RADIUS * 0.9); if (t !== null && t < d) d = Math.max(0, t); }
  const fx = e.x, fz = e.z, tx = fx + cx * d, tz = fz + cz * d;
  for (const o of s.ents) {
    if (!o.alive || o.id === e.id) continue;
    const t = clamp((o.x - fx) * cx + (o.z - fz) * cz, 0, d), px = fx + cx * t, pz = fz + cz * t;
    if (hyp(o.x - px, o.z - pz) < 1.4 + C.RADIUS && (Math.abs(o.y - e.y) < 2 || Math.abs(o.y - hAt(s, tx, tz)) < 2)) hurt(s, o, e.id, sp.dmg, (o.x - px) || -cz, (o.z - pz) || cx, sp.kb, sp.key, { stun: sp.stun });
  }
  for (const p of s.props) {
    if (p.dead || p.heldBy >= 0 || p.orbit >= 0) continue;
    const t = clamp((p.x - fx) * cx + (p.z - fz) * cz, 0, d), px = fx + cx * t, pz = fz + cz * t, dd = hyp(p.x - px, p.z - pz);
    if (dd < 1.0 + p.r) { p.hp -= sp.dmg; p.lastBy = e.id; p.vx += ((p.x - px) / (dd || 1)) * 6 / p.mass; p.vz += ((p.z - pz) / (dd || 1)) * 6 / p.mass; }
  }
  const fy = e.y;
  e.x = tx; e.z = tz; e.y = hAt(s, tx, tz); e.vy = 0; e.vx = cx * 3; e.vz = cz * 3; e.iframe = Math.max(e.iframe, 0.15); // 段差も越える
  s.events.push({ t: 'blink', id: e.id, fx, fz, fy, tx, tz, ty: e.y });
}

// 瓦礫嵐: まわりの物体をまとめて浮かせ、狙った場所へ飛ばす
function telek(s, e, sp, cx, cz) {
  const got = [];
  for (const p of s.props) {
    if (p.dead || p.heldBy >= 0 || p.orbit >= 0 || FIXED[p.kind]) continue;
    if (hyp(p.x - e.x, p.z - e.z) < sp.range) got.push(p);
  }
  for (let i = 0; got.length < sp.min; i++) { const ra = Math.atan2(cz, cx) + (i - 1) * 1.1, p = addProp(s, 'chunk', e.x + Math.cos(ra) * 1.7, e.z + Math.sin(ra) * 1.7, e.id, true); if (!p) break; got.push(p); }
  const d = clamp(e.aimDist, 5, 22), ax = e.x + cx * d, az = e.z + cz * d;
  for (const p of got) {
    const dx = ax - p.x, dz = az - p.z, l = hyp(dx, dz) || 1, v = clamp(sp.speed / Math.sqrt(p.mass), 14, sp.speed);
    p.vx = dx / l * v; p.vz = dz / l * v; p.hot = true; p.thrownBy = e.id; p.thrownT = 0; p.spell = sp.key; p.life = Math.max(p.life, 3);
    p.y += 0.7; p.fly = true; p.vy = clamp((hAt(s, ax, az) + 0.4 - p.y) / (l / v), -v * 0.8, v * 0.8);
  }
  s.events.push({ t: 'telek', id: e.id, x: e.x, z: e.z, n: got.length, pids: got.map((p) => p.id) });
}

// 岩の輪: まわりの物体を引き寄せて自分のまわりを回らせ、最後に外へ飛ばす
function startOrbit(s, e, sp) {
  const got = [];
  for (const p of s.props) {
    if (p.dead || p.heldBy >= 0 || p.orbit >= 0 || FIXED[p.kind]) continue;
    if (hyp(p.x - e.x, p.z - e.z) < sp.range) got.push(p);
  }
  got.sort((a, b) => hyp(a.x - e.x, a.z - e.z) - hyp(b.x - e.x, b.z - e.z));
  if (got.length > sp.max) got.length = sp.max;
  while (got.length < sp.min) { const p = addProp(s, 'chunk', e.x, e.z, e.id, true); if (!p) break; got.push(p); }
  got.forEach((p, i) => { p.orbit = e.id; p.orbA = i / got.length * 6.283; p.hot = false; p.vx = p.vz = 0; p.thrownBy = -1; p.cd = 0.2; p.life = Math.max(p.life, sp.dur + 2); });
  e.orbitT = sp.dur;
  s.events.push({ t: 'orbit', id: e.id, n: got.length });
}

function updateZones(s) {
  const dt = C.DT;
  for (const z of s.zones) {
    z.t -= dt; z.tick -= dt; const tick = z.tick <= 0; if (tick) z.tick = 0.25;
    if (z.type === 'tornado') {
      const sp = SPELLS.WW;
      z.x += z.vx * dt; z.z += z.vz * dt;
      { const g = hAt(s, z.x, z.z); if (g > z.y + 0.8) { z.x -= z.vx * dt; z.z -= z.vz * dt; z.vx = -z.vx; z.vz = -z.vz; } else z.y = g; } // 段は上がれず、はね返る
      for (const b of s.blocks) {
        if (b.dead) continue;
        const o = { x: z.x, z: z.z }, n = pushOutBlock(o, 1.0, b); if (!n) continue;
        z.x = o.x; z.z = o.z; const vn = z.vx * n[0] + z.vz * n[1];
        if (vn < 0) { z.vx -= 2 * vn * n[0]; z.vz -= 2 * vn * n[1]; }
        if (tick) hitBlock(s, b, sp.sdmg, z.x, z.z);
      }
      if (hyp(z.x, z.z) > s.arenaR + 1) z.t = 0;
      for (const e of s.ents) {
        if (!e.alive || e.id === z.owner || Math.abs(e.y - z.y) > 1.9) continue;
        const dx = z.x - e.x, dz = z.z - e.z, d = hyp(dx, dz); if (d > z.r) continue;
        const ux = dx / (d || 1), uz = dz / (d || 1);
        e.kx += (ux * 16 - uz * 20) * dt; e.kz += (uz * 16 + ux * 20) * dt; // 吸い込みながら回す
        if (tick) hurt(s, e, z.owner, sp.dmg, 0, 0, 0, 'WW', { dot: true });
        if (z.t <= 0) hurt(s, e, z.owner, sp.endDmg, -ux, -uz, sp.kb, 'WW');
      }
      for (const p of s.props) {
        if (p.dead || p.heldBy >= 0 || p.orbit >= 0) continue;
        const dx = z.x - p.x, dz = z.z - p.z, d = hyp(dx, dz); if (d > z.r + 1) continue;
        const ux = dx / (d || 1), uz = dz / (d || 1), m = 1 / p.mass;
        p.vx += (ux * 22 - uz * 40) * dt * m; p.vz += (uz * 22 + ux * 40) * dt * m;
        if (hyp(p.vx, p.vz) > 9) { p.hot = true; p.thrownBy = z.owner; p.thrownT = 1; p.spell = 'WW'; }
      }
    } else if (z.type === 'blizzard') {
      const sp = SPELLS.IW;
      for (const e of s.ents) {
        if (!e.alive || e.id === z.owner || Math.abs(e.y - z.y) > 1.9 || hyp(z.x - e.x, z.z - e.z) > z.r) continue;
        e.slowT = Math.max(e.slowT, 0.5);
        if (tick) hurt(s, e, z.owner, sp.dmg * 0.5, 0, 0, 0, 'IW', { dot: true });
      }
    }
    else if (z.type === 'storm' && tick && (z.n++ % 2 === 0)) { // 雷雲: 0.5秒ごとに、中のいちばん近い相手へ落雷
      const sp = SPELLS.LW; let tg = null, bd = z.r;
      for (const e of s.ents) { if (!e.alive || e.id === z.owner || Math.abs(e.y - z.y) > 1.9) continue; const d = hyp(z.x - e.x, z.z - e.z); if (d < bd) { bd = d; tg = e; } }
      let sx, sz;
      if (tg) { sx = tg.x; sz = tg.z; hurt(s, tg, z.owner, sp.dmg, tg.x - z.x || 1, tg.z - z.z, sp.kb, 'LW', { stun: sp.stun }); }
      else { const a = rnd(s) * 6.283, rr = z.r * Math.sqrt(rnd(s)); sx = z.x + Math.cos(a) * rr; sz = z.z + Math.sin(a) * rr; }
      for (const p of s.props) { if (!p.dead && hyp(p.x - sx, p.z - sz) < p.r + 0.8) { p.hp -= sp.dmg; p.lastBy = z.owner; } }
      for (const b of s.blocks) { if (!b.dead && blockDist(b, sx, sz) < 0.6) { hitBlock(s, b, sp.sdmg, sx, sz); break; } }
      s.events.push({ t: 'strike', x: sx, z: sz, zx: z.x, zz: z.z, hit: tg ? tg.id : -1 });
    }
    else if (z.type === 'hole') { // ブラックホール: 人も物も吸い寄せ、中心で削り、最後にはじける
      const sp = SPELLS.GG;
      for (const e of s.ents) {
        if (!e.alive || e.id === z.owner || Math.abs(e.y - z.y) > 1.9) continue;
        const dx = z.x - e.x, dz = z.z - e.z, d = hyp(dx, dz); if (d > z.r) continue;
        const ux = dx / (d || 1), uz = dz / (d || 1), pull = d > 0.8 ? 24 : 0;
        e.kx += ux * pull * dt; e.kz += uz * pull * dt;
        if (tick && d < 2.2) hurt(s, e, z.owner, sp.dmg, 0, 0, 0, 'GG', { dot: true });
      }
      for (const p of s.props) {
        if (p.dead || p.heldBy >= 0 || p.orbit >= 0 || FIXED[p.kind]) continue;
        const dx = z.x - p.x, dz = z.z - p.z, d = hyp(dx, dz); if (d > z.r + 1 || d < 0.6) continue;
        p.vx += dx / d * 40 * dt / p.mass; p.vz += dz / d * 40 * dt / p.mass;
      }
      if (z.t <= 0) { s.events.push({ t: 'holeEnd', x: z.x, z: z.z, r: 3.6 }); aoe(s, z.x, z.z, 3.6, sp.endDmg, sp.kb, z.owner, 'GG', -1, sp.sdmg, -1, null, z.y); }
    } else if (z.type === 'abyss') { // 奈落: 中の相手から体力を吸う
      const sp = SPELLS.DD, own = s.ents[z.owner];
      for (const e of s.ents) {
        if (!e.alive || e.id === z.owner || Math.abs(e.y - z.y) > 1.9 || hyp(z.x - e.x, z.z - e.z) > z.r) continue;
        e.slowT = Math.max(e.slowT, 0.4);
        if (tick && s.phase === 'fight') { hurt(s, e, z.owner, sp.dmg, 0, 0, 0, 'DD', { dot: true }); if (own) heal(s, own, sp.dmg * 0.35); }
      }
    } else if (z.type === 'thorns') { // 茨の森: 入った瞬間に足を取られ、中では遅くなって削られる
      const sp = SPELLS.PP;
      for (const e of s.ents) {
        if (!e.alive || e.id === z.owner || Math.abs(e.y - z.y) > 1.9 || hyp(z.x - e.x, z.z - e.z) > z.r) continue;
        if (!z.seen[e.id] && e.iframe <= 0) { z.seen[e.id] = 1; e.rootT = Math.max(e.rootT, sp.root); s.events.push({ t: 'rooted', id: e.id, x: e.x, z: e.z }); }
        e.slowT = Math.max(e.slowT, 0.5);
        if (tick) hurt(s, e, z.owner, sp.dmg, 0, 0, 0, 'PP', { dot: true });
      }
    } else if (z.type === 'blaze') { // 野火: 中にいると燃える。木箱なども焼ける
      const sp = SPELLS.FP;
      for (const e of s.ents) {
        if (!e.alive || e.id === z.owner || Math.abs(e.y - z.y) > 1.9 || hyp(z.x - e.x, z.z - e.z) > z.r) continue;
        if (tick) { hurt(s, e, z.owner, sp.dmg, 0, 0, 0, 'FP', { dot: true }); e.burnT = Math.max(e.burnT, 1); e.burnBy = z.owner; e.burnKey = 'FP'; }
      }
      if (tick) for (const p of s.props) { if (!p.dead && hyp(p.x - z.x, p.z - z.z) < z.r) { p.hp -= 2.5; p.lastBy = z.owner; } }
    } else if (z.type === 'mist') { // 闇霧: 中の相手は狙いが乱れ、霧に隠れた持ち主は狙われにくい
      for (const e of s.ents) { if (e.alive && e.id !== z.owner && Math.abs(e.y - z.y) < 1.9 && hyp(z.x - e.x, z.z - e.z) < z.r) { e.blindT = 0.3; e.slowT = Math.max(e.slowT, 0.2); } }
    }
    if (z.t <= 0) { z.dead = true; s.events.push({ t: 'zoneEnd', zid: z.id, type: z.type, x: z.x, z: z.z }); }
  }
  if (s.zones.some((z) => z.dead)) s.zones = s.zones.filter((z) => !z.dead);
}

function throwHeld(s, e) {
  const p = release(s, e); if (!p) return;
  const a = e.aim, cx = Math.cos(a), cz = Math.sin(a), v = clamp(C.THROW_SPEED / Math.sqrt(p.mass), 20, C.THROW_SPEED);
  p.x = e.x + cx * (C.RADIUS + p.r + 0.4); p.z = e.z + cz * (C.RADIUS + p.r + 0.4);
  p.vx = cx * v; p.vz = cz * v; p.hot = true; p.thrownBy = e.id; p.thrownT = 0; p.spell = 'LE';
  { const d = clamp(e.aimDist, 3, 40), ty = (e.aimY != null ? e.aimY : hAt(s, e.x + cx * d, e.z + cz * d) + 1.1) - 0.6; p.y = e.y + 0.7; p.fly = true; p.vy = clamp((ty - p.y) / (d / v), -v * 0.8, v * 0.8); } // 狙った高さへまっすぐ飛ぶ
  e.state = 'recover'; e.stT = 0.28; e.spell = 'LE'; e.castBuf = 0;
  s.stats.throws++;
  s.events.push({ t: 'throw', id: e.id, pid: p.id, kind: p.kind, x: p.x, z: p.z, ang: a });
}

function fireBeam(s, e, sp, cx, cz, m) {
  const y0 = e.y + 1.25, yAt = (t) => y0 + m * t;
  let best = sp.range, hitE = null, hitP = null, hitB = null;
  for (let t = 0.6; t < best; t += 0.4) { if (yAt(t) < hAt(s, e.x + cx * t, e.z + cz * t) + 0.05) { best = t; break; } } // 地形で止まる
  for (const b of s.blocks) {
    if (b.dead) continue;
    const t = rayBlock(e.x, e.z, cx, cz, b, sp.w * 0.5);
    if (t !== null && t < best && yAt(t) < b.y0 + b.levels * C.LEVEL_H) { best = t; hitB = b; hitP = null; hitE = null; }
  }
  for (const p of s.props) {
    if (p.dead || p.heldBy === e.id || p.orbit === e.id) continue;
    const t = rayCircle(e.x, e.z, cx, cz, p.x, p.z, p.r + sp.w * 0.5);
    if (t !== null && t < best && yAt(t) > p.y - 0.3 && yAt(t) < p.y + propH(p)) { best = t; hitP = p; hitE = null; hitB = null; }
  }
  for (const o of s.ents) {
    if (!o.alive || o.id === e.id) continue;
    const t = rayCircle(e.x, e.z, cx, cz, o.x, o.z, C.RADIUS + sp.w * 0.5);
    if (t !== null && t < best && yAt(t) > o.y - 0.3 && yAt(t) < o.y + 2.6) { best = t; hitE = o; hitP = null; hitB = null; }
  }
  const pts = [[e.x + cx * 1.0, e.z + cz * 1.0, yAt(1)], [e.x + cx * best, e.z + cz * best, yAt(best)]];
  const ids = [];
  if (hitB) hitBlock(s, hitB, sp.sdmg, pts[1][0], pts[1][1]);
  if (hitP) { hitP.hp -= sp.dmg; hitP.lastBy = e.id; }
  if (hitE) {
    if (hurt(s, hitE, e.id, sp.dmg, cx, cz, sp.kb, sp.key, sp)) ids.push(hitE.id);
    pts[1] = [hitE.x, hitE.z, hitE.y + 1.2];
    // 連鎖: 当たった相手から、近くの相手へ次々に伝う(chainN 回まで。同じ相手には1回)
    let from = hitE; const seen = new Set([hitE.id]);
    for (let hop = 0; hop < (sp.chainN || 1) && sp.chainR > 0; hop++) {
      let c = null, cd = sp.chainR;
      for (const o of s.ents) {
        if (!o.alive || o.id === e.id || seen.has(o.id) || Math.abs(o.y - from.y) > 3) continue;
        const d = hyp(o.x - from.x, o.z - from.z);
        if (d < cd) { cd = d; c = o; }
      }
      if (!c) break;
      pts.push([c.x, c.z, c.y + 1.2]); seen.add(c.id);
      if (hurt(s, c, e.id, sp.chainDmg, c.x - from.x, c.z - from.z, sp.kb, sp.key, { stun: sp.stun * 0.5 })) ids.push(c.id);
      from = c;
    }
  }
  if ((hitE || hitP) && sp.chainR > 0) { // 当たった所の近くにいる、ほかの人の魔物にも伝う
    const hx = pts[1][0], hz = pts[1][1];
    for (const q of s.props) { if (q.dead || q === hitP || !MON[q.kind] || q.owner === e.id || hyp(q.x - hx, q.z - hz) > sp.chainR) continue; q.hp -= sp.chainDmg; q.lastBy = e.id; pts.push([q.x, q.z, q.y + 0.8]); }
  }
  s.events.push({ t: 'beam', id: e.id, pts, hit: ids, spell: sp.key, pow: !!sp.pow });
}

function inCone(e, a, half, range, x, z, pad) {
  const dx = x - e.x, dz = z - e.z, d = hyp(dx, dz);
  if (d > range + pad) return -1;
  if (d < 1.2) return d;
  let da = Math.atan2(dz, dx) - a;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  return Math.abs(da) <= half ? d : -1;
}

function fireCone(s, e, sp, a, cx, cz) {
  s.events.push({ t: 'cone', id: e.id, x: e.x, z: e.z, y: e.y, ang: a, range: sp.range, half: sp.half, spell: sp.key });
  for (const o of s.ents) {
    if (!o.alive || o.id === e.id || Math.abs(o.y - e.y) > 1.8) continue;
    const d = inCone(e, a, sp.half, sp.range, o.x, o.z, C.RADIUS);
    if (d < 0) continue;
    const f = 1 - 0.45 * clamp(d / sp.range, 0, 1);
    hurt(s, o, e.id, sp.dmg, o.x - e.x || cx, o.z - e.z || cz, sp.kb * f, sp.key, sp);
  }
  for (const p of s.projs) {
    if (p.owner === e.id || !sp.reflect || Math.abs(p.y - 1.2 - e.y) > 1.8) continue;
    if (inCone(e, a, sp.half, sp.range, p.x, p.z, p.r) < 0) continue;
    const dx = p.x - e.x, dz = p.z - e.z, d = hyp(dx, dz) || 1, spd = hyp(p.vx, p.vz);
    p.vx = dx / d * spd; p.vz = dz / d * spd; p.owner = e.id; p.life = defOf(p.spell, p.pow).life;
    s.events.push({ t: 'reflect', pid: p.id, by: e.id, x: p.x, z: p.z });
  }
  // 物体を吹き飛ばす(当たれば痛い)
  for (const p of s.props) {
    if (p.dead || p.heldBy >= 0 || p.orbit >= 0 || Math.abs(p.y - e.y) > 1.8) continue;
    const d = inCone(e, a, sp.half, sp.range, p.x, p.z, p.r);
    if (d < 0) continue;
    const dx = p.x - e.x, dz = p.z - e.z, l = hyp(dx, dz) || 1, imp = sp.kb * (1 - 0.45 * clamp(d / sp.range, 0, 1)) * 1.25 / p.mass;
    p.vx += dx / l * imp; p.vz += dz / l * imp;
    if (hyp(p.vx, p.vz) > 9) { p.hot = true; p.thrownBy = e.id; p.thrownT = 1; p.spell = sp.key; s.events.push({ t: 'shove', pid: p.id, by: e.id, x: p.x, z: p.z }); }
  }
  for (const b of s.blocks) {
    if (b.dead || e.y < b.y0 - 1 || e.y > b.y0 + b.levels * C.LEVEL_H) continue;
    const qx = clamp(e.x + cx * 2, b.x - b.hw, b.x + b.hw), qz = clamp(e.z + cz * 2, b.z - b.hd, b.z + b.hd);
    if (inCone(e, a, sp.half, sp.range * 0.6, qx, qz, 0) >= 0) hitBlock(s, b, sp.sdmg, qx, qz);
  }
}

// ---- CPU ----
function chooseSpell(s, e, b, P, tg, d) {
  let near = null, nd = 1e9;
  for (const o of s.ents) {
    if (!o.alive || o.id === e.id) continue;
    const dd = hyp(o.x - e.x, o.z - e.z);
    if (dd < nd) { nd = dd; near = o; }
  }
  b.grab = -1;
  return e.atk; // 特殊と必殺技は botThink が状況を見て別に使う
}

const ATK_GAP = 0.5; // CPUは攻撃を特殊より短い間隔で撃つ

// ---- CPUの道探し: 段差や建物でまっすぐ行けないとき、1mマスの表で「相手までの歩数」を広げ、歩数が減る向きへ進む ----
const NAV_N = 100, NAV_O = 50, NAV_DX = [1, -1, 0, 0, 1, 1, -1, -1], NAV_DZ = [0, 0, 1, -1, 1, -1, 1, -1], NAV_OPP = [1, 0, 3, 2, 7, 6, 5, 4];
function navBase(s) {
  const nv = s.nav;
  if (s.time - nv.t < 0.5) return nv;
  nv.t = s.time;
  const fresh = nv.ver !== s.terrVer; nv.ver = s.terrVer;
  for (let j = 0; j < NAV_N; j++) for (let i = 0; i < NAV_N; i++) {
    const x = i + 0.5 - NAV_O, z = j + 0.5 - NAV_O, c = j * NAV_N + i;
    nv.bad[c] = hyp(x, z) > s.arenaR - 0.6 ? 1 : 0;
    if (!fresh) continue;
    // 地形が変わったときだけ: 各マスから8方向へ、実際の歩き方(0.25mごとに0.6mまで上がれる)で進めるかを調べておく
    nv.h[c] = hAt(s, x, z); let m = 0;
    for (let k = 0; k < 8; k++) {
      let h = nv.h[c], ok = true;
      for (let q = 1; q <= 4; q++) { const g = hAt(s, x + NAV_DX[k] * q / 4, z + NAV_DZ[k] * q / 4); if (g - h > C.STEP_UP) { ok = false; break; } h = g; }
      if (ok) m |= 1 << k;
    }
    nv.up[c] = m;
  }
  for (const b of s.blocks) {
    if (b.dead) continue;
    for (let j = Math.max(0, Math.floor(b.z - b.hd - 0.6 + NAV_O)); j <= Math.min(NAV_N - 1, Math.floor(b.z + b.hd + 0.6 + NAV_O)); j++)
      for (let i = Math.max(0, Math.floor(b.x - b.hw - 0.6 + NAV_O)); i <= Math.min(NAV_N - 1, Math.floor(b.x + b.hw + 0.6 + NAV_O)); i++) nv.bad[j * NAV_N + i] = 1;
  }
  return nv;
}
function buildNav(s, b, tx, tz) {
  const N = NAV_N, nv = navBase(s), dist = b.nav || (b.nav = new Int16Array(N * N)), q = b.navQ || (b.navQ = new Int16Array(N * N));
  dist.fill(-1);
  let qh = 0, qt = 0;
  const st = clamp(Math.floor(tz + NAV_O), 0, N - 1) * N + clamp(Math.floor(tx + NAV_O), 0, N - 1);
  dist[st] = 0; q[qt++] = st;
  while (qh < qt) {
    const c = q[qh++], ci = c % N, cj = (c / N) | 0, dc = dist[c] + 1;
    for (let k = 0; k < 8; k++) {
      const ni = ci + NAV_DX[k], nj = cj + NAV_DZ[k];
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const n = nj * N + ni;
      if (dist[n] >= 0 || nv.bad[n] || !(nv.up[n] & (1 << NAV_OPP[k]))) continue; // n から c へ歩けない(上り段)。下りはいつでも可
      dist[n] = dc; q[qt++] = n;
    }
  }
}
function navDir(s, e, b) {
  const N = NAV_N, nv = s.nav, dist = b.nav; if (!dist) return null;
  const ci = clamp(Math.floor(e.x + NAV_O), 0, N - 1), cj = clamp(Math.floor(e.z + NAV_O), 0, N - 1), c = cj * N + ci;
  let best = dist[c] >= 0 ? dist[c] : 32000, bi = -1;
  for (let k = 0; k < 8; k++) {
    const ni = ci + NAV_DX[k], nj = cj + NAV_DZ[k]; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
    const n = nj * N + ni;
    if (dist[n] < 0 || dist[n] >= best || !(nv.up[c] & (1 << k))) continue;
    best = dist[n]; bi = k;
  }
  if (bi < 0) return null;
  const tx = ci + NAV_DX[bi] + 0.5 - NAV_O - e.x, tz = cj + NAV_DZ[bi] + 0.5 - NAV_O - e.z, l = hyp(tx, tz) || 1;
  return [tx / l, tz / l];
}
// まっすぐ歩いて行けるか(上り段と建物がない。下りは飛び降りる)
function walkLine(s, e, tg) {
  const dx = tg.x - e.x, dz = tg.z - e.z, d = hyp(dx, dz) || 1e-6;
  let h = e.y;
  for (let t = 1; t < d; t += 1) { const g = hAt(s, e.x + dx / d * t, e.z + dz / d * t); if (g - h > 1.0) return false; h = g; }
  return tg.y - h <= 1.0 && !losBlocked(s, e.x, e.z, tg.x, tg.z);
}
const edgeR = (s) => Math.min(s.arenaR, s.safeR - 1.5); // CPUが「これより外は危ない」とみなす半径
function margin0(s, e) { return edgeR(s) - hyp(e.x, e.z); }

function botThink(s, e) {
  const b = e.bot, P = DIFF[b.diff], inp = neutralInput();
  inp.aim = e.aim; inp.aimDist = e.aimDist; inp.hasAim = true;
  b.retT -= C.DT;
  let tg = s.ents[b.tg];
  const lost = (o) => o.bt[7] > 0 && hyp(o.x - e.x, o.z - e.z) > 5; // 闇隠れ: 近づかないと見つけられない
  if (!tg || !tg.alive || tg === e || b.retT <= 0 || lost(tg)) {
    let tot = 0; const cand = [];
    for (const o of s.ents) {
      if (!o.alive || o.id === e.id || lost(o)) continue;
      let w = 1 / (hyp(o.x - e.x, o.z - e.z) + 5);
      if (o.hp < 40) w *= 1.4;
      if (o.id === b.tg) w *= 1.5;
      if (o.id === e.lastHitBy && s.time - e.lastHitT < 3) w *= 1.6;
      cand.push([o, w]); tot += w;
    }
    tg = null;
    let r = rnd(s) * tot;
    for (const [o, w] of cand) { r -= w; if (r <= 0) { tg = o; break; } }
    if (!tg && cand.length) tg = cand[0][0];
    b.tg = tg ? tg.id : -1; b.retT = 1.5 + rnd(s) * 2.5;
  }
  if (!tg) return inp;
  const dx = tg.x - e.x, dz = tg.z - e.z, d = hyp(dx, dz) || 1e-6, ux = dx / d, uz = dz / d;

  // 移動: 間合いを保って横に動く
  b.strafeT -= C.DT;
  if (b.strafeT <= 0) { b.strafe = rnd(s) < 0.5 ? -1 : 1; b.strafeT = 0.8 + rnd(s) * 1.8; b.range = 8 + rnd(s) * 7; }
  const tgMargin = s.arenaR - hyp(tg.x, tg.z); // (相手を島の外へ押し出せるかの目安なので、島のふちのまま)
  const hunt = tgMargin < 6 && margin0(s, e) > tgMargin + 1 && P.smart > 0.5;
  const ak = SPELLS[e.atk], reach = ak.kind === 'beam' ? ak.range : ak.kind === 'cone' ? ak.range + 0.6 : ak.kind === 'summon' ? 12 : ak.kind === 'wave' ? ak.speed * ak.life : 30; // 攻撃が届く間合いに入る
  const f = clamp((d - Math.min(hunt ? 4.5 : b.range, reach * 0.75)) / 4, -1, 1);
  let mx = ux * f - uz * b.strafe * 0.8, mz = uz * f + ux * b.strafe * 0.8;
  // 段差や建物でまっすぐ行けず、近づきたい(または射線が通らない)ときは、坂を回る道をたどる
  b.navT -= C.DT;
  if (!walkLine(s, e, tg) && (f > 0.15 || losBlocked(s, e.x, e.z, tg.x, tg.z, e.y, tg.y))) {
    if (b.navT <= 0 || b.navTg !== tg.id) { buildNav(s, b, tg.x, tg.z); b.navT = 0.5; b.navTg = tg.id; }
    const nd2 = navDir(s, e, b);
    if (nd2) { mx = nd2[0] - nd2[1] * b.strafe * 0.15; mz = nd2[1] + nd2[0] * b.strafe * 0.15; }
  }
  b.itT -= C.DT;
  if (b.itT <= 0) { // 要るアイテムを探す: 体力が減っている / 魔力が切れかけ / 必殺技がまだ(近くにあれば)
    b.itT = 0.6; b.item = null; let bd = 1e9;
    if (rnd(s) < 0.35 + P.smart * 0.6) for (const it of s.items) {
      if (it.t > 0 || hyp(it.x, it.z) > s.safeR - 1.5) continue;
      const dd = hyp(it.x - e.x, it.z - e.z), lim = it.type === 'hp' ? (e.hp < 45 ? 26 : e.hp < 80 ? 12 : 0) : it.type === 'mana' ? (e.mana < 30 ? 22 : e.mana < 55 ? 9 : 0) : (e.ult < 76 ? 11 : 0);
      if (dd < lim && dd < bd) { bd = dd; b.item = it; }
    }
  }
  if (b.item && b.item.t <= 0 && e.held < 0) {
    const it = b.item, ix = it.x - e.x, iz = it.z - e.z, il = hyp(ix, iz) || 1;
    if (walkLine(s, e, it)) { mx = ix / il * 1.2; mz = iz / il * 1.2; }
    else {
      if (b.navT <= 0 || b.navTg !== 'i' + it.id) { buildNav(s, b, it.x, it.z); b.navT = 0.5; b.navTg = 'i' + it.id; }
      const nd3 = navDir(s, e, b); if (nd3) { mx = nd3[0] * 1.2; mz = nd3[1] * 1.2; }
    }
  }
  if (b.detour > 0) { b.detour -= C.DT; mx = -uz * b.strafe * 1.2 + ux * 0.2; mz = ux * b.strafe * 1.2 + uz * 0.2; }
  const r = hyp(e.x, e.z) || 1e-6, margin = edgeR(s) - r;
  if (margin < 5.5) { const w = clamp((5.5 - margin) / 2.8, 0, 3); mx -= e.x / r * w; mz -= e.z / r * w; }
  for (const m of s.meteors) {
    if (m.owner === e.id) continue;
    const nk = 'n' + m.id;
    if (b.seen[nk] === undefined) b.seen[nk] = rnd(s) < P.notice ? 1 : 0;
    if (!b.seen[nk]) continue;
    const ax = e.x - m.x, az = e.z - m.z, ad = hyp(ax, az) || 1e-6;
    if (ad < m.r + 1.8) { mx += ax / ad * 2.4; mz += az / ad * 2.4; }
  }
  for (const zn of s.zones) { // 竜巻と吹雪から出る
    if (zn.owner === e.id) continue;
    const ax = e.x - zn.x, az = e.z - zn.z, ad = hyp(ax, az) || 1e-6;
    if (ad < zn.r + 1.5 && P.smart > 0.5) { mx += ax / ad * 1.8; mz += az / ad * 1.8; }
  }
  for (const p of s.props) { // 爆弾岩から離れる
    if ((p.kind !== 'bomb' && p.kind !== 'barrel') || p.owner === e.id || p.dead) continue;
    if (p.kind === 'barrel' && !p.hot) continue;
    const nk = 'n' + p.id;
    if (b.seen[nk] === undefined) b.seen[nk] = rnd(s) < P.notice ? 1 : 0;
    if (!b.seen[nk]) continue;
    const ax = e.x - p.x, az = e.z - p.z, ad = hyp(ax, az) || 1e-6;
    if (ad < SPELLS.FE.aoe + 1.5) { mx += ax / ad * 2.2; mz += az / ad * 2.2; }
  }
  for (const bl of s.blocks) { // 建物にこすらない
    if (bl.dead) continue;
    const cxp = clamp(e.x, bl.x - bl.hw, bl.x + bl.hw), czp = clamp(e.z, bl.z - bl.hd, bl.z + bl.hd), ax = e.x - cxp, az = e.z - czp, ad = hyp(ax, az);
    if (ad < 2.0 && ad > 1e-6) { const w = (2.0 - ad) / 2.0 * 1.5; mx += ax / ad * w; mz += az / ad * w; }
  }
  const ml = hyp(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  if (ml > 0.3) { // 進む先が建物なら、空いている向きへ回り込む
    const base = Math.atan2(mz, mx);
    const free = (a) => { const qx = Math.cos(a), qz = Math.sin(a); for (const bl of s.blocks) { if (bl.dead) continue; const t = rayBlock(e.x, e.z, qx, qz, bl, C.RADIUS + 0.25); if (t !== null && t < 2.8) return false; } return hAt(s, e.x + qx * 1.6, e.z + qz * 1.6) <= e.y + 1.0; };
    if (!free(base)) for (const off of [0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5]) { const a = base + off * b.strafe; if (free(a)) { mx = Math.cos(a); mz = Math.sin(a); break; } }
  }
  if (ml > 0.5 && hyp(e.vx, e.vz) < 1.3 && e.state !== 'windup' && e.stunT <= 0) { b.stuckT += C.DT; if (b.stuckT > 0.45) { b.stuckT = 0; b.strafe = -b.strafe; b.strafeT = 1; b.detour = 0.7; } } else b.stuckT = 0;
  inp.mx = mx; inp.mz = mz;

  // 回避(弾と、飛んでくる物体)
  const canAct = e.stunT <= 0 && e.state !== 'dodge';
  if (canAct && e.dodgeCd <= 0) {
    const threat = (p, key, pr) => {
      if (b.seen[key] || Math.abs(p.y - e.y - (p.gy !== undefined || p.kind ? 0 : 1.2)) > 2.2) return false;
      const rx = e.x - p.x, rz = e.z - p.z, sp2 = p.vx * p.vx + p.vz * p.vz;
      if (sp2 < 1) return false;
      const tca = (rx * p.vx + rz * p.vz) / sp2;
      if (tca <= 0 || tca > P.react + 0.28) return false;
      const cxp = p.x + p.vx * tca - e.x, czp = p.z + p.vz * tca - e.z;
      if (hyp(cxp, czp) > pr + C.RADIUS + 0.6) return false;
      b.seen[key] = 1;
      if (rnd(s) < P.dodgeP) {
        const spd = Math.sqrt(sp2); let sx = -p.vz / spd, sz = p.vx / spd;
        if (sx * e.x + sz * e.z > 0) { sx = -sx; sz = -sz; }
        inp.dodge = true; inp.mx = sx; inp.mz = sz;
      }
      return true;
    };
    let done = false;
    for (const p of s.projs) { if (p.owner !== e.id && threat(p, p.id, p.r)) { done = true; break; } }
    if (!done) for (const p of s.props) { if (p.hot && p.thrownBy !== e.id && threat(p, 'h' + p.id + '_' + p.thrownBy, p.r)) { done = true; break; } }
    if (!done) for (const m of s.meteors) {
      const key = 'm' + m.id;
      if (m.owner === e.id || b.seen[key] || m.t > 0.32 || Math.abs(m.y - e.y) > 3) continue;
      const ax = e.x - m.x, az = e.z - m.z, ad = hyp(ax, az) || 1e-6;
      if (ad > m.r + C.RADIUS) continue;
      b.seen[key] = 1;
      if (rnd(s) < P.dodgeP) {
        let sx = ax / ad, sz = az / ad;
        if (margin < 5) { sx = -e.x / r; sz = -e.z / r; }
        inp.dodge = true; inp.mx = sx; inp.mz = sz;
      }
      break;
    }
  }

  // 移動スキルを攻めや離脱に使う(技ごとに使いどころが違う)
  if (canAct && e.dodgeCd <= 0 && !inp.dodge && P.smart > 0.5 && rnd(s) < 0.03) {
    let nr = null, nd = 1e9;
    for (const o of s.ents) { if (!o.alive || o.id === e.id) continue; const dd = hyp(o.x - e.x, o.z - e.z); if (dd < nd) { nd = dd; nr = o; } }
    if (nr) {
      const qx = (nr.x - e.x) / (nd || 1), qz = (nr.z - e.z) / (nd || 1), mv = SPELLS[e.mov]; let sg = 0;
      if (Math.abs(nr.y - e.y) > 1.8) sg = 0;
      else if (e.mov === 'mF' && nd < 3) sg = -1;
      else if (e.mov === 'mE' && nd > 2.5 && nd < 6.5) sg = 1;
      else if (e.mov === 'mL' && nd > 2 && nd < 7.5) sg = 1;
      else if (e.mov === 'mG' && nd > 3 && nd < 8) sg = 1;
      else if (e.mov === 'mP' && e.hp < 100) sg = nd < 6 ? -1 : 1;
      else if ((e.mov === 'mI' || e.mov === 'mW' || e.mov === 'mD') && nd < 4.5 && e.hp < 60) sg = -1;
      if (sg && hyp(e.x + qx * sg * mv.dist, e.z + qz * sg * mv.dist) < edgeR(s) - 2.5) { inp.dodge = true; inp.mx = qx * sg; inp.mz = qz * sg; }
    }
  }

  // 攻撃と特殊
  b.castT -= C.DT;
  let aimProp = null;
  if (e.held >= 0) {
    // つかんでいる: 少し構えてから投げる
    b.holdT += C.DT; b.plan = null;
    const wait = P.loadGap * 2 + 0.2, blocked = losBlocked(s, e.x, e.z, tg.x, tg.z, e.y, tg.y);
    if (e.state === 'idle' && e.stunT <= 0 && (b.holdT > wait + (blocked ? 1.4 : 0))) { inp.cast = true; b.castT = P.gap[0] + (P.gap[1] - P.gap[0]) * rnd(s); }
  } else if (e.state === 'idle' && e.stunT <= 0) {
    b.holdT = 0;
    { // 必殺技と特殊: 状況が合えば使う
      const k = SPELLS[e.spc], el = k.el || (e.spc === 'sB' ? 9 : e.spc === 'zR' ? 11 : 0), near = d < 16;
      let nd = 1e9; for (const o of s.ents) if (o.alive && o.id !== e.id) nd = Math.min(nd, hyp(o.x - e.x, o.z - e.z));
      const want = el === 11 ? nd < 6 : el === 10 ? d < 9 : el === 2 ? nd < k.r : el === 6 ? nd < k.r - 1.5 : el === 8 ? e.hp < C.HP * 0.7 : el === 4 ? d < 12 || e.hp < 60 : el === 7 ? near || e.hp < 50 : near;
      if (e.ult >= C.ULT_MAX && d < 15 && s.phase === 'fight' && rnd(s) < 0.02 + P.smart * 0.06 && !losBlocked(s, e.x, e.z, tg.x, tg.z, e.y, tg.y)) inp.ult = true;
      else if (e.spcCd <= 0 && e.mana >= k.cost + 8 && want && s.phase === 'fight' && rnd(s) < 0.01 + P.smart * 0.04) { inp.special = true; b.castT = Math.max(b.castT, 0.5); }
    }
    if (!inp.ult && !inp.special && !b.plan && b.castT <= 0) {
      b.plan = chooseSpell(s, e, b, P, tg, d);
      b.waitT = 0;
      b.err = (rnd(s) * 2 - 1) * P.aimErr;
      tg = s.ents[b.tg] || tg;
    }
    if (b.plan) {
      const sp = SPELLS[b.plan], isS = b.plan === e.spc;
      if (e.mana >= sp.cost) {
        if (isS) inp.special = true; else inp.cast = true;
        b.chg = sp.kind !== 'grab' && d > 8 && e.mana >= POW[b.plan].cost + 6 && rnd(s) < (P.charge || 0.3);
        b.plan = null;
        b.castT = (P.gap[0] + (P.gap[1] - P.gap[0]) * rnd(s)) * (isS ? 1 : ATK_GAP);
        if (sp.kind === 'grab') b.castT = 0;
      } else {
        b.waitT += C.DT; // 魔力がたまるのを少し待ち、だめなら攻撃に切り替える
        if (b.waitT > 1.2) { b.plan = e.mana >= SPELLS[e.atk].cost ? e.atk : null; b.waitT = 0; b.castT = 0.4; }
      }
    }
  }
  if (b.chg && (e.state === 'windup' || e.state === 'charge')) { if (e.pow || d < 5.5 || e.stunT > 0) b.chg = false; else inp.hold = inp.holdS = true; }
  const curKey = e.spell || b.plan || e.atk;
  if (curKey === 'LE' && e.held < 0 && b.grab >= 0) aimProp = s.props.find((p) => p.id === b.grab && !p.dead && p.heldBy < 0) || null;
  // 狙い(偏差つき)
  if (aimProp) { inp.aim = Math.atan2(aimProp.z - e.z, aimProp.x - e.x); inp.aimDist = hyp(aimProp.x - e.x, aimProp.z - e.z); inp.aimY = aimProp.y + 0.6; return inp; }
  const cur = SPELLS[curKey];
  const tx0 = tg.x - e.x, tz0 = tg.z - e.z, d0 = hyp(tx0, tz0);
  let tt = cur.kind === 'proj' || cur.kind === 'wave' || cur.kind === 'fan' ? d0 / cur.speed : cur.kind === 'zone' || cur.kind === 'cage' ? 0.4 : cur.kind === 'meteor' ? cur.delay * 0.8 : cur.kind === 'beam' ? cur.windup : 0;
  if (e.held >= 0) tt = d0 / 28;
  const tx = tx0 + tg.vx * tt * P.lead, tz = tz0 + tg.vz * tt * P.lead;
  inp.aim = Math.atan2(tz, tx) + b.err;
  inp.aimDist = hyp(tx, tz); inp.aimY = tg.y + 1.1;
  // 闇霧: 霧の中にいると狙いが乱れる。自分の霧に隠れた相手は、近づかないと狙いにくい
  const hidden = d0 > 4.5 && s.zones.some((zn) => zn.type === 'mist' && zn.owner === tg.id && hyp(zn.x - tg.x, zn.z - tg.z) < zn.r);
  if (e.blindT > 0 || hidden) inp.aim += Math.sin(s.time * 4.3 + e.id * 2.1) * (e.blindT > 0 ? 0.55 : 0.4);
  if (curKey === 'WD') inp.aimDist = 0; // 闇霧は自分の足もとに張る
  return inp;
}

// ---- 1ステップ ----
export function step(s, inputs) {
  s.events.length = 0;
  s.time += C.DT;
  if (s.phase === 'matchEnd') return s.events;
  if (s.phase === 'countdown') {
    const before = Math.ceil(s.phaseT);
    s.phaseT -= C.DT;
    const after = Math.ceil(s.phaseT);
    if (after !== before && after > 0) s.events.push({ t: 'count', n: after });
    for (const e of s.ents) {
      const inp = e.human ? (inputs && inputs[e.id]) || neutralInput() : null;
      if (inp && inp.hasAim) { e.aim = inp.aim; e.aimDist = inp.aimDist; e.aimY = inp.aimY ?? null; e.face = e.aim; }
    }
    if (s.phaseT <= 0) { s.phase = 'fight'; s.fightT = 0; s.events.push({ t: 'go' }); }
    return s.events;
  }
  if (s.phase === 'fight') {
    s.fightT += C.DT;
    s.safeR = safeRadiusAt(s.fightT);
  } else if (s.phase === 'roundEnd') {
    s.phaseT -= C.DT;
  }

  for (const e of s.ents) {
    if (!e.alive) { if (e.fallT > 0) { e.fallT += C.DT; e.x += (e.vx + e.kx) * C.DT; e.z += (e.vz + e.kz) * C.DT; e.y -= 28 * e.fallT * C.DT; } continue; }
    const inp = e.human ? (inputs && inputs[e.id]) || neutralInput() : botThink(s, e);
    updateEnt(s, e, inp);
  }
  updateProjs(s);
  updateRends(s);
  updateMeteors(s);
  if (s.phase === 'fight') updateItems(s);
  updateZones(s);
  updateProps(s);
  collide(s);

  // 安全な範囲の外: 0.5秒ごとに体力が減る(だんだん強くなる)。落ちない
  if (s.phase === 'fight') {
    s.safeT += C.DT;
    const tick = s.safeT >= C.SAFE_TICK; if (tick) s.safeT -= C.SAFE_TICK;
    for (const e of s.ents) {
      if (!e.alive) continue;
      const out = hyp(e.x, e.z) > s.safeR;
      e.outT = out ? e.outT + C.DT : 0;
      if (out && tick) {
        const dmg = (C.SAFE_DMG + Math.max(0, s.fightT - C.SHRINK_END) * C.SAFE_DMG_RISE) * C.SAFE_TICK;
        e.hp -= dmg; e.hitFlash = 0.12;
        s.events.push({ t: 'zoneDmg', id: e.id, x: e.x, z: e.z, y: e.y, dmg });
        if (e.hp <= 0) { const by = (s.time - e.lastHitT < 4) ? e.lastHitBy : -1; kill(s, e, by, 'zone', by >= 0 ? e.lastSpell : null); }
      }
    }
  }
  // 浮島の外(島のふちから落ちた): 人は脱落、物体は落ちる
  for (const e of s.ents) {
    if (!e.alive) continue;
    if (hyp(e.x, e.z) > s.arenaR + 0.35) {
      if (s.phase === 'fight') {
        const by = (s.time - e.lastHitT < 4) ? e.lastHitBy : -1;
        s.events.push({ t: 'ringout', id: e.id, by, x: e.x, z: e.z });
        kill(s, e, by, 'ring', by >= 0 ? e.lastSpell : null);
      } else {
        const r = hyp(e.x, e.z); e.x *= s.arenaR / r; e.z *= s.arenaR / r;
      }
    }
  }
  for (const b of s.blocks) {
    if (b.dead) continue;
    if (hyp(b.x, b.z) + Math.min(b.hw, b.hd) > s.arenaR + 0.4) { b.dead = true; s.events.push({ t: 'blockFall', bid: b.id, x: b.x, z: b.z }); }
  }
  // 高台や坂も、浮島の外へ出たら崩れ落ちる(上の建物も一緒に)
  let fell = false;
  for (const t of s.terr) {
    if (t.dead || t.keep || hyp(t.x, t.z) + Math.min(t.hw, t.hd) <= s.arenaR + 0.4) continue;
    t.dead = true; fell = true; s.events.push({ t: 'terrFall', tid: t.id, x: t.x, z: t.z });
  }
  if (fell) {
    rebuildHeights(s); s.terr = s.terr.filter((t) => !t.dead);
    for (const b of s.blocks) if (!b.dead && hAt(s, b.x, b.z) < b.y0 - 0.5) { b.dead = true; s.events.push({ t: 'blockFall', bid: b.id, x: b.x, z: b.z }); }
  }
  if (s.blocks.some((b) => b.dead)) s.blocks = s.blocks.filter((b) => !b.dead);
  if (s.props.some((p) => p.dead)) s.props = s.props.filter((p) => !p.dead);

  if (s.phase === 'fight') {
    let alive = 0, last = -1;
    for (const e of s.ents) if (e.alive) { alive++; last = e.id; }
    if (alive <= 1) {
      s.roundWinner = alive === 1 ? last : -1;
      if (alive === 1) s.ents[last].wins++;
      s.stats.rounds.push({ t: s.fightT, winner: s.roundWinner });
      s.phase = 'roundEnd'; s.phaseT = C.ROUND_END;
      s.events.push({ t: 'roundEnd', winner: s.roundWinner, round: s.round });
    }
  } else if (s.phase === 'roundEnd' && s.phaseT <= 0) {
    const w = s.ents.find((e) => e.wins >= s.roundsToWin);
    if (w) { s.phase = 'matchEnd'; s.matchWinner = w.id; s.events.push({ t: 'matchEnd', winner: w.id }); }
    else startRound(s);
  }
  return s.events;
}

function updateEnt(s, e, inp) {
  const dt = C.DT;
  e.mana = Math.min(C.MANA, e.mana + C.MANA_REGEN * dt);
  e.dodgeCd = Math.max(0, e.dodgeCd - dt);
  e.iframe = Math.max(0, e.iframe - dt);
  e.slowT = Math.max(0, e.slowT - dt);
  e.hitFlash = Math.max(0, e.hitFlash - dt);
  e.castBuf = Math.max(0, e.castBuf - dt);
  e.dodgeBuf = Math.max(0, e.dodgeBuf - dt);
  if (inp.cast) { e.castBuf = C.CAST_BUF; e.bufS = false; }
  if (inp.special) { e.castBuf = C.CAST_BUF; e.bufS = true; }
  e.holdA = !!inp.hold; e.holdB = !!inp.holdS;
  e.ultBuf = inp.ult ? C.CAST_BUF : Math.max(0, e.ultBuf - dt);
  for (let i = 1; i <= NUM_EL; i++) if (e.bt[i] > 0) e.bt[i] = Math.max(0, e.bt[i] - dt);
  e.spcCd = Math.max(0, e.spcCd - dt); e.lockT = Math.max(0, e.lockT - dt);
  { // 魔物の待ち時間は、消えてから(倒されるか、時間切れ)数える
    let og = false; const up = [false, false, false];
    for (const q of s.props) { if (q.dead || q.hp <= 0 || q.owner !== e.id) continue; if (q.kind === 'ogre' && q.pet) og = true; else if (q.kind === 'imp' && q.slot >= 0) up[q.slot] = true; }
    if (e.spc === 'sB' && (og || (e.ogreUp && s.phase === 'fight'))) e.spcCd = SPELLS.sB.cd; // 出ている間は止めておき、消えた時から数える
    e.ogreUp = og;
    for (let k = 0; k < 3; k++) { if (e.impUp[k] && !up[k] && s.phase === 'fight') e.impCd[k] = C.IMP_CD; else if (!up[k]) e.impCd[k] = Math.max(0, e.impCd[k] - dt); e.impUp[k] = up[k]; }
  }
  if (s.phase === 'fight') {
    e.idleT += dt;
    const mk = e.idleT > C.IDLE_MARK && s.ents.filter((o) => o.alive).length > 1;
    if (mk !== e.marked) { e.marked = mk; s.events.push({ t: 'mark', id: e.id, on: mk }); }
    if (!mk) e.ult = Math.min(C.ULT_MAX, e.ult + C.ULT_TIME * dt);                                   // ばれている間は、時間では必殺技がたまらない
    else if (e.idleT > C.IDLE_HURT && e.hp > 1) { e.hp = Math.max(1, e.hp - C.IDLE_DPS * dt); e.idleHurt = true; } // 体力が減り続ける(1 までは減る。とどめは刺さない)
  }
  // 杖を拾う: 近くに落ちている杖と、自分の杖を取り替える(自分の杖はその場に残る)
  e.pickCd = Math.max(0, (e.pickCd || 0) - dt);
  if (inp.pick && e.pickCd <= 0 && e.state === 'idle' && e.held < 0 && e.stunT <= 0) {
    const st = staffNear(s, e);
    if (st) {
      const old = e.slots.slice(); e.slots = st.els.slice(); Object.assign(e, skillsOf(e.slots[0], e.slots[1], e.slots[2])); st.els = old; st.from = e.id;
      e.pickCd = 0.5; e.castBuf = 0;
      s.events.push({ t: 'swap', id: e.id, sid: st.id, x: st.x, z: st.z, y: st.y, els: e.slots.slice(), left: old });
    }
  }
  // ジャンプ: 地面にいて、移動スキルの途中・気絶・根に捕まっている時でなければ跳べる(構えや溜めの途中でも跳べる)
  e.jumpBuf = inp.jump ? C.JUMP_BUF : Math.max(0, (e.jumpBuf || 0) - dt);
  if (e.jumpBuf > 0 && e.vy === 0 && e.y - hAt(s, e.x, e.z) < 0.36 && e.state !== 'dodge' && e.stunT <= 0 && !(e.rootT > 0) && !(e.fallT > 0)) {
    e.vy = C.JUMP_V * (e.bt[5] > 0 ? 1.3 : 1); e.y += 0.02; e.jumpBuf = 0; s.events.push({ t: 'jump', id: e.id, x: e.x, z: e.z, y: e.y });
  }
  if (inp.dodge) { e.dodgeBuf = C.DODGE_BUF; e.dbx = inp.mx; e.dbz = inp.mz; }
  if (inp.hasAim) { e.aim = inp.aim; e.aimDist = inp.aimDist; e.aimY = inp.aimY ?? null; }
  if (e.orbitT > 0) e.orbitT -= dt;
  if (e.held >= 0) {
    e.holdT -= dt;
    if (e.holdT <= 0 || e.stunT > 0) { const p = release(s, e); if (p) s.events.push({ t: 'drop', id: e.id, pid: p.id }); }
  }

  let mx = inp.mx, mz = inp.mz;
  const ml = hyp(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  if (e.beastT > 0) { e.beastT -= dt; if (e.beastT <= 0) { e.beastT = 0; Object.assign(e, skillsOf(e.slots[0], e.slots[1], e.slots[2])); if (e.state !== 'idle' && SPELLS[e.spell] && e.spell[0] === 'z') { e.state = 'idle'; e.spell = null; e.pow = false; e.chT = 0; } s.events.push({ t: 'beast', id: e.id, on: false, x: e.x, z: e.z, y: e.y }); } }
  let speedMul = (e.held >= 0 ? 0.8 : 1) * (e.bt[3] > 0 ? 1.35 : 1) * (e.beastT > 0 ? 1.3 : 1);

  if (e.stunT > 0) {
    e.stunT -= dt; mx = mz = 0; speedMul = 0;
  } else {
    if (e.dodgeBuf > 0 && e.dodgeCd <= 0 && e.state !== 'dodge' && e.state !== 'ult' && e.lockT <= 0) {
      // 移動スキル(2つ目の属性)。詠唱中でも割り込める
      const mv = SPELLS[e.mov];
      let ddx = e.dbx, ddz = e.dbz; const dl = hyp(ddx, ddz), sg = mv.fwd ? 1 : -1;
      if (dl < 0.2) { ddx = sg * Math.cos(e.aim); ddz = sg * Math.sin(e.aim); } else { ddx /= dl; ddz /= dl; }
      e.dx = ddx; e.dz = ddz; e.spell = null; e.pow = false; e.chT = 0; e.dodgeCd = mv.cd; e.dodgeBuf = 0; // 溜めの途中で動くと、溜めは消える
      s.stats.spells[mv.key].casts++;
      s.events.push({ t: 'dodge', id: e.id, x: e.x, z: e.z, key: mv.key, dx: ddx, dz: ddz });
      if (mv.kind === 'blink') { e.state = 'idle'; doBlink(s, e, mv, ddx, ddz); }
      else {
        e.state = 'dodge'; e.stT = mv.time; e.iframe = mv.iframe; e.mvOx = e.x; e.mvOz = e.z; e.mvDone = !mv.pillar;
        if (mv.aoe) explodeAt(s, e.x, e.z, mv, e.id, -1, -1, e.y);
        if (mv.heal) heal(s, e, mv.heal);
      }
    }
    if (e.state === 'dodge') {
      const mv = SPELLS[e.mov];
      e.stT -= dt;
      const v = mv.dist / mv.time;
      e.vx = e.dx * v; e.vz = e.dz * v;
      if (!e.mvDone && hyp(e.x - e.mvOx, e.z - e.mvOz) > 2.6) { e.mvDone = true; addProp(s, 'pillar', e.mvOx, e.mvOz, e.id); }
      if (e.stT <= 0) {
        e.state = 'idle'; e.vx *= 0.3; e.vz *= 0.3;
        if (mv.quake) { s.events.push({ t: 'quake', id: e.id, x: e.x, z: e.z, y: e.y, r: mv.quake, key: mv.key }); aoe(s, e.x, e.z, mv.quake, mv.dmg, mv.kb, e.id, mv.key, -1, mv.sdmg, -1, mv, e.y); }
      }
    } else if (e.state === 'windup') {
      speedMul *= 0.45; e.stT -= dt; e.face = e.lockAim ?? e.aim;
      if (e.stT <= 0) { // 構え終わり: ボタンを押し続けていれば溜めに入る。離していればそのまま放つ
        const held = e.spell === e.atk && e.holdA; // 長押しで溜められるのは攻撃だけ
        if (held) { e.state = 'charge'; e.chT = 0; e.pow = false; s.events.push({ t: 'charge', id: e.id, spell: e.spell }); }
        else letFly(s, e);
      }
    } else if (e.state === 'charge') {
      speedMul *= 0.35; e.chT += dt; e.face = e.aim;
      if (e.lockAim != null) { e.lockAim = e.aim; e.lockSlope = slopeTo(s, e, e.aim); }
      if (!e.pow && e.chT >= C.CHARGE_T && e.mana >= POW[e.spell].cost) { e.pow = true; s.events.push({ t: 'charged', id: e.id, spell: e.spell, x: e.x, z: e.z, y: e.y }); }
      if (!e.holdA || e.chT >= C.CHARGE_T + C.CHARGE_HOLD) letFly(s, e);
    } else if (e.state === 'ult') { // 必殺技: 3組の組み合わせ技を、強化した形で続けて放つ(魔力は使わない。構えは崩されない)
      speedMul *= 0.3; e.stT -= dt; e.face = e.aim;
      if (e.stT <= 0) {
        const key = e.ultKeys[e.ultI], mana = e.mana;
        e.spell = key; e.pow = true; e.lockAim = null; fire(s, e); e.mana = mana; e.pow = false;
        if (SPELLS[key].kind === 'grab' && e.held >= 0) { throwHeld(s, e); e.state = 'ult'; } // つかんだ物は、そのまま投げる
        s.events.push({ t: 'ultHit', id: e.id, i: e.ultI, el: e.ultEls[e.ultI], spell: key, x: e.x, z: e.z, y: e.y, ang: e.aim });
        e.ultI++;
        if (e.ultI >= 3) { e.state = 'recover'; e.stT = C.ULT_END; e.ultKeys = null; } else e.stT = C.ULT_GAP;
      }
    } else if (e.state === 'recover') {
      speedMul *= 0.6; e.stT -= dt;
      if (e.stT <= 0) { e.state = 'idle'; e.spell = null; }
    }
    if (e.state === 'idle' && e.ultBuf > 0 && e.ult >= C.ULT_MAX && e.held < 0 && s.phase === 'fight') { // 必殺技の始まり
      const u = ultOf(e.slots);
      if (u.beast) { // 獣化: 魔物に変身する。攻撃は爪、特殊は咆哮、移動は獣跳びに変わり、足が速く打たれ強い
        e.beastT = C.BEAST_T; e.ult = 0; e.ultBuf = 0; e.castBuf = 0; e.bt[7] = 0; e.atk = 'zC'; e.spc = 'zR'; e.mov = 'mB'; e.spcCd = 0; e.dodgeCd = 0;
        heal(s, e, 25); e.iframe = Math.max(e.iframe, 0.7); e.state = 'recover'; e.stT = 0.6; e.spell = null; e.face = e.aim;
        s.events.push({ t: 'ult', id: e.id, els: u.els, keys: [], name: u.name, x: e.x, z: e.z, y: e.y, ang: e.aim, beast: true });
        s.events.push({ t: 'beast', id: e.id, on: true, x: e.x, z: e.z, y: e.y });
        aoe(s, e.x, e.z, 5, 8, 14, e.id, 'zR', -1, 0, -1, { stun: 0.4 }, e.y);
      } else {
      e.state = 'ult'; e.stT = C.ULT_WIND; e.ult = 0; e.ultI = 0; e.ultKeys = u.keys; e.ultEls = u.hitEls; e.ultBuf = 0; e.castBuf = 0; e.spell = null; e.bt[7] = 0;
      e.iframe = Math.max(e.iframe, C.ULT_WIND); e.face = e.aim;
      s.events.push({ t: 'ult', id: e.id, els: u.els, keys: u.keys, name: u.name, x: e.x, z: e.z, y: e.y, ang: e.aim });
      }
    }
    if (e.state === 'idle' && e.castBuf > 0 && s.phase === 'fight') {
      if (e.held >= 0) throwHeld(s, e); // つかんでいる間は、撃つ = 投げる
      else {
        const key = e.bufS ? e.spc : e.atk, sp = SPELLS[key];
        if (e.bufS && e.spcCd > 0) { e.castBuf = 0; s.events.push({ t: 'nomana', id: e.id, cd: true }); }
        else if (e.mana >= sp.cost) {
          e.state = 'windup'; e.stT = sp.windup * (e.bt[3] > 0 ? 0.7 : 1); e.spell = key; e.pow = false; e.castBuf = 0; e.face = e.aim;
          e.lockAim = sp.kind === 'beam' ? e.aim : null; if (e.lockAim != null) e.lockSlope = slopeTo(s, e, e.aim);
          s.events.push({ t: 'windup', id: e.id, spell: key, dur: sp.windup, ang: e.aim, x: e.x, z: e.z });
        } else {
          e.castBuf = 0; s.events.push({ t: 'nomana', id: e.id });
        }
      }
    }
  }
  e.blindT = Math.max(0, e.blindT - dt);
  if (e.rootT > 0) { e.rootT -= dt; if (e.state !== 'dodge') speedMul = 0; } // 根に捕まっている: 歩けない(移動スキルと魔法は使える)
  if (e.state !== 'dodge') {
    if (e.slowT > 0) speedMul *= 0.5;
    const kl = hyp(e.kx, e.kz); if (kl > 3) speedMul *= 0.4;
    const k = 1 - Math.exp(-C.MOVE_RATE * dt);
    e.vx += (mx * C.MOVE_SPEED * speedMul - e.vx) * k;
    e.vz += (mz * C.MOVE_SPEED * speedMul - e.vz) * k;
    if (e.state === 'idle' && e.stunT <= 0) e.face = e.aim;
  }
  const kd = Math.exp(-C.KB_DECAY * dt);
  e.kx *= kd; e.kz *= kd;
  const px = e.x, pz = e.z;
  e.x += (e.vx + e.kx) * dt; e.z += (e.vz + e.kz) * dt;
  { // 段差: 高い段には上がれず、足場がなければ落ちる
    const r = settle(s, e, C.RADIUS, px, pz, dt);
    if (r[1] > 7) s.events.push({ t: 'land', id: e.id, x: e.x, z: e.z, y: e.y, v: r[1] });
  }
  // 続いている自己強化
  if (e.bt[2] > 0) for (const o of s.ents) if (o.alive && o.id !== e.id && Math.abs(o.y - e.y) < 2.2 && hyp(o.x - e.x, o.z - e.z) < SPELLS.sI.r) o.slowT = Math.max(o.slowT, 0.3); // 凍気
  if (e.bt[8] > 0) heal(s, e, SPELLS.sP.heal * dt);                                                                                                                              // 光合成
  if (e.bt[5] > 0) for (let i = s.projs.length - 1; i >= 0; i--) {                                                                                                                // 風の護り
    const p = s.projs[i]; if (p.owner === e.id || hyp(p.x - e.x, p.z - e.z) > SPELLS.sW.r + p.r || Math.abs(p.y - (e.y + 1)) > 2.4) continue;
    s.events.push({ t: 'deflect', id: e.id, x: p.x, z: p.z, y: p.y, spell: p.spell }); s.projs.splice(i, 1);
  }
  if (e.burnT > 0) { // 燃えている
    e.burnT -= dt; e.burnTick -= dt;
    if (e.burnTick <= 0) { e.burnTick = 0.5; hurt(s, e, e.burnBy, 2, 0, 0, 0, e.burnKey, { dot: true }); }
  }
  if (e.poisT > 0 && e.alive) { // 毒
    e.poisT -= dt; e.poisTick -= dt;
    if (e.poisTick <= 0) { e.poisTick = 0.5; hurt(s, e, e.poisBy, 1, 0, 0, 0, e.poisKey, { dot: true }); }
  }
  if (e.leechT > 0 && e.alive) { // 吸命の種: 削った分が種をまいた人へ
    e.leechT -= dt; e.leechTick -= dt;
    if (e.leechTick <= 0) { e.leechTick = 0.5; hurt(s, e, e.leechBy, 2, 0, 0, 0, 'DP', { dot: true }); const o = s.ents[e.leechBy]; if (o && o !== e) heal(s, o, 2); }
  }
}

function explodeAt(s, x, z, sp, by, skipId, skipBlock, y) {
  s.events.push({ t: 'explode', x, z, y, r: sp.aoe, spell: sp.key, pow: !!sp.pow, by });
  aoe(s, x, z, sp.aoe, sp.aoeDmg ?? sp.dmg, (sp.kind === 'proj' ? 0.8 : 1) * sp.kb, by, sp.key, skipId, sp.aoeSdmg ?? sp.sdmg, skipBlock, sp.aoeFx ? sp : null, y);
}

// 次元斬: 予告の線が出てから少しおいて、線の上(幅 w)にあるものをまとめて断つ。壁の向こうにも届く
function updateRends(s) {
  for (const r of s.rends) {
    r.t -= C.DT; if (r.t > 0) continue;
    r.dead = true;
    const sp = defOf(r.spell, r.pow), cx = Math.cos(r.ang), cz = Math.sin(r.ang), hits = [];
    const along = (x, z) => { const dx = x - r.x, dz = z - r.z, u = dx * cx + dz * cz; return u < 0.5 || u > r.len ? -1 : Math.abs(-dx * cz + dz * cx); };
    for (const e of s.ents) { if (!e.alive || e.id === r.owner) continue; const d = along(e.x, e.z); if (d >= 0 && d < r.w + 0.5 && hurt(s, e, r.owner, sp.dmg, -cz * (Math.sign(-(e.x - r.x) * cz + (e.z - r.z) * cx) || 1), cx * (Math.sign(-(e.x - r.x) * cz + (e.z - r.z) * cx) || 1), sp.kb, r.spell, sp)) hits.push(e.id); }
    for (const p of s.props) { if (p.dead) continue; const d = along(p.x, p.z); if (d >= 0 && d < r.w * 0.6 + p.r && p.owner !== r.owner) { p.hp -= 200; p.lastBy = r.owner; } }
    for (const b of s.blocks) { if (b.dead) continue; const d = along(b.x, b.z); if (d >= 0 && d < r.w * 0.5 + Math.min(b.hw, b.hd)) hitBlock(s, b, sp.sdmg, b.x, b.z); }
    s.events.push({ t: 'rendCut', rid: r.id, id: r.owner, x: r.x, z: r.z, y: r.y, ang: r.ang, len: r.len, w: r.w, ids: hits, spell: r.spell });
  }
  if (s.rends.some((r) => r.dead)) s.rends = s.rends.filter((r) => !r.dead);
}
function updateProjs(s) {
  for (let i = s.projs.length - 1; i >= 0; i--) {
    const p = s.projs[i], sp = defOf(p.spell, p.pow);
    p.x += p.vx * C.DT; p.z += p.vz * C.DT; p.life -= C.DT;
    let dead = false;
    if (sp.kind === 'wave') { // 地面をはう波: 人と物体を貫き、建物と上り段で止まる。下り段は流れ落ちる
      const g = hAt(s, p.x, p.z);
      if (g > p.gy + 0.8) { s.events.push({ t: 'impact', x: p.x, z: p.z, y: p.gy, spell: p.spell }); s.projs.splice(i, 1); continue; }
      p.gy = g; p.y = g + 1;
      for (const e of s.ents) {
        if (!e.alive || e.id === p.owner || e.iframe > 0 || p.hit[e.id] || e.y - p.gy > 0.9 || p.gy - e.y > 1.6) continue; // 0.9m より高く跳んでいれば飛び越せる
        if (hyp(e.x - p.x, e.z - p.z) > p.r + C.RADIUS) continue;
        p.hit[e.id] = 1; hurt(s, e, p.owner, sp.dmg, p.vx, p.vz, sp.kb, p.spell, sp);
      }
      for (const w of s.props) {
        if (w.dead || w.heldBy === p.owner || w.orbit === p.owner || p.hit['p' + w.id] || Math.abs(w.y - p.gy) > 1.6) continue;
        if (hyp(w.x - p.x, w.z - p.z) > p.r + w.r) continue;
        p.hit['p' + w.id] = 1; w.hp -= sp.dmg; w.lastBy = p.owner;
      }
      for (const b of s.blocks) {
        if (b.dead || blockDist(b, p.x, p.z) > 0.5 || p.gy < b.y0 - 1 || p.gy > b.y0 + b.levels * C.LEVEL_H) continue;
        hitBlock(s, b, sp.sdmg, p.x, p.z); s.events.push({ t: 'impact', x: p.x, z: p.z, y: p.gy, spell: p.spell }); dead = true; break;
      }
      if (!dead && p.life <= 0) { s.events.push({ t: 'fizzle', x: p.x, z: p.z, y: p.gy, spell: p.spell }); dead = true; }
      if (dead) s.projs.splice(i, 1);
      continue;
    }
    p.y += p.vy * C.DT; // 狙った高さへまっすぐ飛ぶ
    if (sp.home) { // 追いかける弾: 前方にいる近い相手へ、少しずつ曲がる
      let tg = null, td = 14; const v = hyp(p.vx, p.vz) || 1;
      for (const e of s.ents) { if (!e.alive || e.id === p.owner || e.bt[7] > 0) continue; const dx = e.x - p.x, dz = e.z - p.z, d = hyp(dx, dz); if (d < td && (dx * p.vx + dz * p.vz) / (d * v || 1) > 0.3) { td = d; tg = e; } }
      if (tg) { const want = Math.atan2(tg.z - p.z, tg.x - p.x), cur = Math.atan2(p.vz, p.vx); let da = want - cur; da = Math.atan2(Math.sin(da), Math.cos(da)); const na = cur + clamp(da, -sp.home * C.DT, sp.home * C.DT); p.vx = Math.cos(na) * v; p.vz = Math.sin(na) * v; p.vy += ((tg.y + 1.2 - p.y) * 3 - p.vy) * Math.min(1, 6 * C.DT); }
    }
    const boom = (skipE, skipB) => { if (sp.aoe) explodeAt(s, p.x, p.z, sp, p.owner, skipE, skipB, p.y - 1.1); else s.events.push({ t: 'impact', x: p.x, z: p.z, y: p.y - 1.2, spell: p.spell }); dead = true; };
    for (const e of s.ents) {
      if (!e.alive || e.id === p.owner || e.iframe > 0 || p.y < e.y - 0.3 || p.y > e.y + 2.6) continue;
      if (hyp(e.x - p.x, e.z - p.z) > p.r + C.RADIUS) continue;
      hurt(s, e, p.owner, sp.dmg, p.vx, p.vz, sp.kb, p.spell, sp);
      boom(e.id, -1); break;
    }
    if (!dead) for (const w of s.props) {
      if (w.dead || w.heldBy === p.owner || w.orbit === p.owner || p.y < w.y - 0.3 || p.y > w.y + propH(w)) continue;
      if (hyp(w.x - p.x, w.z - p.z) > p.r + w.r) continue;
      w.hp -= sp.dmg; w.lastBy = p.owner; boom(-1, -1); break;
    }
    if (!dead && !sp.ghost) for (const b of s.blocks) { // (ghost = 壁や障害物をすり抜ける弾)
      if (b.dead || blockDist(b, p.x, p.z) > p.r * 0.6 || p.y > b.y0 + b.levels * C.LEVEL_H) continue; // 屋根より上は越えていく
      hitBlock(s, b, sp.sdmg, p.x, p.z); boom(-1, b.id); break;
    }
    if (!dead && !sp.ghost && p.y < hAt(s, p.x, p.z) + 0.12) boom(-1, -1); // 地面や段の壁に当たる
    if (!dead && p.life <= 0) { if (sp.aoe) explodeAt(s, p.x, p.z, sp, p.owner, -1, -1, p.y - 1.1); else s.events.push({ t: 'fizzle', x: p.x, z: p.z, y: p.y - 1.2, spell: p.spell }); dead = true; }
    if (!dead && (hyp(p.x, p.z) > C.ARENA_R + 14 || p.y < -8)) dead = true;
    if (dead) s.projs.splice(i, 1);
  }
}

function updateMeteors(s) {
  for (let i = s.meteors.length - 1; i >= 0; i--) {
    const m = s.meteors[i];
    m.t -= C.DT;
    if (m.t > 0) continue;
    const sp = defOf(m.spell, m.pow);
    s.events.push({ t: 'meteorHit', mid: m.id, x: m.x, z: m.z, y: m.y, r: m.r, spell: m.spell, pow: !!m.pow, by: m.owner });
    aoe(s, m.x, m.z, m.r, sp.dmg, sp.kb, m.owner, m.spell, -1, sp.sdmg, -1, sp, m.y);
    if (sp.leave) addProp(s, sp.leave, m.x, m.z, m.owner);
    s.meteors.splice(i, 1);
  }
}

function breakProp(s, p) {
  if (p.dead) return;
  p.dead = true;
  if (p.heldBy >= 0) { const h = s.ents[p.heldBy]; if (h && h.held === p.id) { h.held = -1; h.holdT = 0; } p.heldBy = -1; }
  s.events.push({ t: 'propBreak', pid: p.id, kind: p.kind, x: p.x, z: p.z });
  if (p.kind === 'bomb' || p.kind === 'barrel') explodeAt(s, p.x, p.z, SPELLS.FE, p.thrownBy >= 0 ? p.thrownBy : p.owner >= 0 ? p.owner : p.lastBy, -1, -1, p.y);
}

function updateProps(s) {
  const dt = C.DT;
  for (const p of s.props) {
    if (p.dead) continue;
    const K = PROP[p.kind];
    p.t += dt; p.life -= dt; p.cd = Math.max(0, p.cd - dt);
    if (p.orbit >= 0) {
      // 岩の輪: 持ち主のまわりを回る。触れた相手と建物を削り、最後に外へ飛ぶ
      const h = s.ents[p.orbit], sp = SPELLS.EW;
      if (!h || !h.alive || h.orbitT <= 0 || h.stunT > 0.25) {
        const launch = h && h.alive && h.orbitT <= 0;
        p.orbit = -1;
        if (launch) { p.vx = Math.cos(p.orbA) * sp.launch; p.vz = Math.sin(p.orbA) * sp.launch; p.hot = true; p.thrownBy = h.id; p.thrownT = 0.4; p.spell = 'EW'; s.events.push({ t: 'shove', pid: p.id, by: h.id, x: p.x, z: p.z }); }
      } else {
        p.orbA += 4.2 * dt; const rr = 2.7 + p.r * 0.4;
        p.x += (h.x + Math.cos(p.orbA) * rr - p.x) * 0.35; p.z += (h.z + Math.sin(p.orbA) * rr - p.z) * 0.35; p.vx = p.vz = 0; p.y = h.y; p.vy = 0;
        if (p.cd <= 0) {
          for (const o of s.ents) {
            if (!o.alive || o.id === h.id || Math.abs(o.y - h.y) > 1.6 || hyp(o.x - p.x, o.z - p.z) > p.r + C.RADIUS + 0.15) continue;
            hurt(s, o, h.id, sp.dmg, o.x - h.x, o.z - h.z, sp.kb, 'EW'); p.cd = 0.5; break;
          }
          if (p.cd <= 0) for (const b of s.blocks) { if (b.dead || blockDist(b, p.x, p.z) > p.r) continue; hitBlock(s, b, sp.sdmg, p.x, p.z); p.cd = 0.5; break; }
        }
        if (p.hp <= 0) breakProp(s, p);
        continue;
      }
    }
    if (p.heldBy >= 0) {
      // つかまれている: 持ち主の前に浮く(盾にもなる)
      const h = s.ents[p.heldBy];
      if (!h || !h.alive || h.held !== p.id) { p.heldBy = -1; }
      else {
        const tx = h.x + Math.cos(h.aim) * (C.RADIUS + p.r + 0.9), tz = h.z + Math.sin(h.aim) * (C.RADIUS + p.r + 0.9);
        p.x += (tx - p.x) * 0.3; p.z += (tz - p.z) * 0.3; p.vx = p.vz = 0; p.y = h.y; p.vy = 0; p.fly = false;
        if (p.life <= 0 || p.hp <= 0) breakProp(s, p);
        continue;
      }
    }
    if (p.life <= 0 || p.hp <= 0) { breakProp(s, p); continue; }
    if (p.hot) p.thrownT += dt;
    // ゴーレム: 持ち主以外のいちばん近い相手へ歩いて殴る
    const M = MON[p.kind];
    if (M && !p.hot) {
      let tg = null, td = 1e9;
      for (const e of s.ents) { if (!e.alive || e.id === p.owner) continue; const d = hyp(e.x - p.x, e.z - p.z); if (d < td) { td = d; tg = e; } }
      if (tg && s.phase === 'fight') {
        const ux = (tg.x - p.x) / (td || 1), uz = (tg.z - p.z) / (td || 1), reach = p.r + C.RADIUS + 0.6;
        p.face = Math.atan2(uz, ux);
        const k = 1 - Math.exp(-6 * dt), go = p.wind > 0 || td < reach * 0.8 ? 0 : M.speed;
        p.vx += (ux * go - p.vx) * k; p.vz += (uz * go - p.vz) * k;
        if (p.wind > 0) {
          p.wind -= dt;
          if (p.wind <= 0) {
            const sp = SPELLS[M.key];
            if (td < reach + 0.9 && Math.abs(tg.y - p.y) < 1.6) hurt(s, tg, p.owner, sp.dmg * (p.pow && p.kind !== 'golem' ? 1.3 : 1), ux, uz, sp.kb, M.key, (p.el && RIDER[p.el]) || undefined);
            s.events.push({ t: 'golemHit', pid: p.id, kind: p.kind, x: p.x + ux * (p.r + 0.4), z: p.z + uz * (p.r + 0.4) }); p.cd = M.cd;
          }
        } else if (td < reach && p.cd <= 0) { p.wind = M.wind; s.events.push({ t: 'golemWind', pid: p.id }); }
      } else { p.vx *= 0.9; p.vz *= 0.9; }
    } else {
      const fr = Math.exp(-(p.hot ? 0.5 : 3.2) * dt); p.vx *= fr; p.vz *= fr;
      if (p.kind === 'totem' && !p.hot && p.cd <= 0 && s.phase === 'fight') { // 雷の樹: 見えているいちばん近い相手へ落雷
        const sp = SPELLS.LP; let tg = null, td = sp.range;
        for (const e of s.ents) { if (!e.alive || e.id === p.owner) continue; const d = hyp(e.x - p.x, e.z - p.z); if (d < td && !losBlocked(s, p.x, p.z, e.x, e.z, p.y + 1.2, e.y)) { td = d; tg = e; } }
        if (tg) { const ok = hurt(s, tg, p.owner, sp.dmg, tg.x - p.x, tg.z - p.z, sp.kb, 'LP', sp); s.events.push({ t: 'beam', id: p.owner, pts: [[p.x, p.z], [tg.x, tg.z]], hit: ok ? [tg.id] : [], from: 'totem' }); p.cd = sp.every; }
      } else if (p.kind === 'tree' && p.cd <= 0) { // 癒しの大樹: 近くにいる持ち主を回復
        const sp = SPELLS.EP, h = s.ents[p.owner];
        if (h && h.alive && Math.abs(h.y - p.y) < 2.6 && hyp(h.x - p.x, h.z - p.z) < sp.range) heal(s, h, sp.heal * 0.5);
        p.cd = 0.5;
      }
    }
    const ppx = p.x, ppz = p.z;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.fly) { // 投げられて飛んでいる: 狙った高さへまっすぐ。地面に着いたら転がる。段の壁に当たれば止まる
      p.y += p.vy * dt; const g = hAt(s, p.x, p.z);
      if (p.y <= g) {
        if (g - p.y > 0.7) { p.x = ppx; p.z = ppz; p.vx *= -0.2; p.vz *= -0.2; p.hot = false; p.thrownBy = -1; p.hp -= 20; s.events.push({ t: 'thud', x: p.x, z: p.z, y: p.y, kind: p.kind }); if (p.kind === 'bomb' || p.kind === 'barrel') p.hp = 0; }
        else p.y = g;
        p.fly = false; p.vy = 0;
      }
    } else {
      const r = settle(s, p, p.r, ppx, ppz, dt);
      if (r[0]) { if (p.hot) { s.events.push({ t: 'thud', x: p.x, z: p.z, y: p.y, kind: p.kind }); p.hp -= 20; p.hot = false; p.thrownBy = -1; if (p.kind === 'bomb' || p.kind === 'barrel') p.hp = 0; } p.vx *= -0.3; p.vz *= -0.3; }
    }
    const spd = hyp(p.vx, p.vz);
    if (p.hot && spd < 6) { p.hot = false; p.thrownBy = -1; }
    const f = clamp(spd / 24, 0.4, 1.15);
    // 建物
    let touching = null;
    for (const b of s.blocks) {
      if (b.dead || p.y >= b.y0 + b.levels * C.LEVEL_H) continue;
      const n = pushOutBlock(p, p.r, b); if (!n) continue;
      touching = b;
      if (p.hot) {
        if (p.kind === 'bomb' || p.kind === 'barrel') { p.hp = 0; break; }
        hitBlock(s, b, K.sdmg * f, p.x - n[0] * p.r, p.z - n[1] * p.r);
        s.events.push({ t: 'thud', x: p.x, z: p.z, kind: p.kind });
        p.hp -= 30; p.hot = false; p.thrownBy = -1;
      }
      const vn = p.vx * n[0] + p.vz * n[1];
      if (vn < 0) { p.vx -= n[0] * vn * 1.25; p.vz -= n[1] * vn * 1.25; p.vx *= 0.5; p.vz *= 0.5; }
    }
    if (M && SPELLS[M.key].sdmg) {
      if (touching && p.wind <= 0) { p.stuckT += dt; if (p.stuckT > 0.5 && p.cd <= 0) { hitBlock(s, touching, SPELLS[M.key].sdmg, p.x, p.z); s.events.push({ t: 'golemHit', pid: p.id, kind: p.kind, x: p.x, z: p.z }); p.cd = 1.0; p.stuckT = 0; } }
      else if (!touching) p.stuckT = 0;
    }
    // 飛んできた物体が人に当たる
    if (p.hot && p.hp > 0) for (const e of s.ents) {
      if (!e.alive || e.iframe > 0 || p.y > e.y + 2.4 || p.y + 1.4 < e.y) continue;
      if (e.id === p.thrownBy && p.thrownT < 0.35) continue;
      if (e.id === p.thrownBy && p.spell !== 'LE') continue;
      if (hyp(e.x - p.x, e.z - p.z) > p.r + C.RADIUS) continue;
      if (p.kind === 'bomb' || p.kind === 'barrel') { p.hp = 0; break; }
      hurt(s, e, p.thrownBy, K.dmg * f, p.vx, p.vz, 9 + p.mass * 3, p.spell);
      s.events.push({ t: 'thud', x: p.x, z: p.z, kind: p.kind });
      p.hp -= 25; p.vx *= 0.2; p.vz *= 0.2; p.hot = false; p.thrownBy = -1;
      break;
    }
    if (hyp(p.x, p.z) > s.arenaR + 0.3) { p.dead = true; if (p.heldBy >= 0) { const h = s.ents[p.heldBy]; if (h) { h.held = -1; } } s.events.push({ t: 'propFall', pid: p.id, kind: p.kind, x: p.x, z: p.z }); continue; }
    if (p.hp <= 0) breakProp(s, p);
  }
  // 物体どうし
  const ps = s.props;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]; if (a.dead || a.heldBy >= 0 || a.orbit >= 0) continue;
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j]; if (b.dead || b.heldBy >= 0 || b.orbit >= 0) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz), min = a.r + b.r;
      if (d >= min || d < 1e-6) continue;
      const ux = dx / d, uz = dz / d, ov = min - d, wa = b.mass / (a.mass + b.mass), wb = 1 - wa;
      a.x -= ux * ov * wa; a.z -= uz * ov * wa; b.x += ux * ov * wb; b.z += uz * ov * wb;
      if (a.hot || b.hot) {
        const hotOne = a.hot ? a : b, other = a.hot ? b : a;
        if (hotOne.kind === 'bomb' || hotOne.kind === 'barrel') { hotOne.hp = 0; continue; }
        other.hp -= 22; hotOne.hp -= 15;
        other.vx += hotOne.vx * 0.5 * hotOne.mass / other.mass; other.vz += hotOne.vz * 0.5 * hotOne.mass / other.mass;
        hotOne.vx *= 0.4; hotOne.vz *= 0.4; hotOne.hot = false;
        s.events.push({ t: 'thud', x: other.x, z: other.z, kind: other.kind });
      }
    }
  }
}

function collide(s) {
  const es = s.ents;
  for (let i = 0; i < es.length; i++) {
    const a = es[i]; if (!a.alive) continue;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j]; if (!b.alive) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz), min = C.RADIUS * 2;
      if (d >= min || d < 1e-6 || Math.abs(a.y - b.y) > 1.6) continue;
      const push = (min - d) / 2, ux = dx / d, uz = dz / d;
      a.x -= ux * push; a.z -= uz * push; b.x += ux * push; b.z += uz * push;
    }
    for (const p of s.props) {
      if (p.dead || p.heldBy === a.id || p.orbit === a.id || p.hot || Math.abs(a.y - p.y) > 1.6) continue;
      const dx = a.x - p.x, dz = a.z - p.z, d = hyp(dx, dz), min = C.RADIUS + p.r;
      if (d >= min) continue;
      if (d < 1e-6) { a.x += min; continue; }
      const share = p.heldBy >= 0 ? 0 : PROP[p.kind].push, ov = min - d, ux = dx / d, uz = dz / d;
      a.x += ux * ov * (1 - share); a.z += uz * ov * (1 - share);
      p.x -= ux * ov * share; p.z -= uz * ov * share;
    }
    for (const b of s.blocks) {
      if (b.dead) continue;
      const n = pushOutBlock(a, C.RADIUS, b); if (!n) continue;
      // 建物に叩きつけられる
      const kn = -(a.kx * n[0] + a.kz * n[1]);
      if (kn > C.SLAM_SPEED && s.phase === 'fight') {
        a.kx += n[0] * kn; a.kz += n[1] * kn;
        hitBlock(s, b, 30, a.x - n[0] * C.RADIUS, a.z - n[1] * C.RADIUS);
        s.events.push({ t: 'slam', id: a.id, x: a.x, z: a.z });
        hurt(s, a, a.lastHitBy, 6, 1, 0, 0, a.lastSpell, { stun: 0.2 });
      } else if (kn > 0) { a.kx += n[0] * kn; a.kz += n[1] * kn; }
    }
  }
}

// 人間の席をCPUに操縦させる(自動操縦・自己テスト用)
export function autopilotInput(s, id) {
  const e = s.ents[id];
  if (!e || !e.alive || s.phase === 'countdown' || s.phase === 'matchEnd') return neutralInput();
  return botThink(s, e);
}
