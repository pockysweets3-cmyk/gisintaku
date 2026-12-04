# ランク戦 効果音の一覧(Lumina SFX で作成、2026-11-28 作り込み版)

出どころ: https://github.com/LuminaBench/lumina-sfx (v1.5.0)。ゲームに組み込んでの配布は商用可・クレジット表記不要。音の集まりを素材集として再配布するのは不可。

## スキルと戦闘の音(素材を重ねて作ったもの)

| 名前 | 使う場面 | 重ねた素材(音量) | 種類 | 録音のクレジット |
|---|---|---|---|---|
| slash | 刃を振る | energy-blade-swing + light-blade-swish(0.45) | 3 | Knife Swing 1_3 / Joao_Janz (CC0-1.0) |
| bladehit | 刃が当たった | beam-cutter-strike + bright-energy-impact-on-armor(0.5) | 3 | Metal Hit Clang / dslrguide (CC0-1.0) |
| bladeon | 刃に持ち替え | energy-blade-ignite | 1 | — |
| bladehum | 刃を構えている間のうなり(ループ) | energy-blade-hum-loop | 1 | — |
| rapid | 速射 | pulse-laser-burst + optical-pulse-snap(0.45) | 3 | — |
| scatter | 散弾(分割が多いほど太く低く) | plasma-cannon-shot + pneumatic-dart-launch(0.5) + prism-laser-triple(0.3) | 2 | — |
| homing | 誘導弾を撃つ | arcade-missile-compact-ignition-snap + missile-pass-zip(0.45) | 2 | Cannon Fires, Take 3, Quarter Speed, Debris / CHallSmith (CC0-1.0) |
| homingby | 誘導弾が横を抜ける | missile-pass-zip | 1 | — |
| burst | 炸裂弾を撃つ | gravity-projector-shot + pneumatic-launcher-practice-report(0.45) | 2 | Cannon Fires, Take 3, Quarter Speed, Debris / CHallSmith (CC0-1.0) |
| boom | 爆発(近い) | grenade-explosion + concrete-fountain-rim-hard-impact-and-scatter(0.35) + supersonic-boom-heard-from-cockpit-cabin(0.25) | 2 | Concrete Breaks Several Denoised / loganzsound (CC0-1.0); Firecracker Explosion / unfa (CC0-1.0); Foley_Rocks_Stones_Impacts_Mono.wav / Nox_Sound (CC0-1.0); Scrap metal dropping / crashing / SamsterBirdies (CC0-1.0); Water Splash / felix.blume (CC0-1.0) |
| boomfar | 爆発(遠い) | distant-blast-roll | 1 | Distant Gunfire / iainmccurdy (CC0-1.0); Firecracker Explosion / unfa (CC0-1.0) |
| snipe | 狙撃 | magnetic-rail-ping + clipped-energy-shot-in-a-tunnel(0.8) + distant-blast-roll(0.22) | 2 | Distant Gunfire / iainmccurdy (CC0-1.0); Firecracker Explosion / unfa (CC0-1.0); Light Switch ON / OFF / FillSoko (CC0-1.0); Squeaking tram departing.wav / dersinnsspace (CC0-1.0) |
| snipechg | ため(狙撃は音程が上がる、分割弾は低め)(ループ) | prism-repeater-capacitor-charge-loop | 1 | — |
| sniperdy | 狙撃のため完了 | optical-pulse-snap | 1 | — |
| whiz | 敵の弾が横を抜ける | bullet-whiz | 3 | — |
| shon | 盾を張る | energy-blade-ignite + electrical-arc-snap(0.3) | 1 | — |
| shhum | 盾のうなり(ループ) | energy-blade-hum-loop + electrical-arc-loop(0.15) | 1 | — |
| shblock | 盾で受けた | energy-shield-block | 3 | Car peels off / therisingorder (CC0-1.0); Wooden Chest Lid Latches Open.wav / The_Frisbee_of_Peace (CC0-1.0) |
| shgraze | 盾をかすった | energy-shield-light-grazing-contact | 2 | — |
| shbreak | 枯渇で盾が切れた | energy-shield-collapse + electrical-arc-snap(0.5) | 1 | Light Switch On Off.flac / qubodup (CC0-1.0); Squeaking tram departing.wav / dersinnsspace (CC0-1.0) |
| wall | 壁を出す | soft-servo-work-arm-connects + energy-blade-ignite(0.6) + electrical-arc-snap(0.35) | 1 | — |
| walldown | 壁が消える | sci-fi-barricade-power-loss | 1 | Tapedeck open and closing / stecman (CC0-1.0) |
| wallhit | 壁に弾が当たる | energy-shield-light-grazing-contact | 3 | — |
| padset | 跳躍板を置く | drone-docked-charge-contact | 1 | Tapedeck open and closing / stecman (CC0-1.0) |
| pad | 跳躍板で跳ぶ | pneumatic-dart-launch + magnetic-rail-ping(0.5) + light-blade-swish(0.5) | 2 | Knife Swing 1_3 / Joao_Janz (CC0-1.0) |
| cloak | 隠密に入る | blink-teleport + low-pass-match-cut(0.6) | 1 | — |
| uncloak | 隠密を解く | blink-teleport | 1 | — |
| dash | ダッシュ | brushed-metal-whip-cut + pneumatic-dart-launch(0.3) + low-pass-match-cut(0.5) | 3 | — |
| rlstart | リロード開始 | energy-rifle-empty-cell-release | 1 | Light Switch ON / OFF / FillSoko (CC0-1.0) |
| rlend | リロード完了 | energy-rifle-hard-cell-reload-snap | 1 | SWITCH BUTTON PRESSING.wav / EricsSoundschmiede (CC0-1.0) |
| dry | 使えないときの空撃ち | empty-action-click | 1 | — |
| swap | 持ち替え・弾の調整 | settings-tab-walnut-detent | 1 | Light Switch ON / OFF / FillSoko (CC0-1.0) |
| impact | 建物・地面に着弾 | concrete-fountain-rim-glancing-projectile-hit | 3 | Concrete Breaks Several Denoised / loganzsound (CC0-1.0); Foley_Rocks_Stones_Impacts_Mono.wav / Nox_Sound (CC0-1.0); Water Splash / felix.blume (CC0-1.0) |
| ricochet | 跳弾(着弾の1割) | metal-ricochet | 2 | — |
| hitbody | 体に被弾 | bright-energy-impact-on-armor + electrical-arc-snap(0.2) | 3 | Metal Hit Clang / dslrguide (CC0-1.0) |
| death | 撃破された | energy-shield-collapse + electrical-arc-snap(0.6) + arcade-glass-cluster-scattering(0.4) | 1 | Glass Breaking.wav / 21100375 (CC0-1.0); Light Switch On Off.flac / qubodup (CC0-1.0); Squeaking tram departing.wav / dersinnsspace (CC0-1.0); breaking glass / hifijohn (CC0-1.0) |
| warn | 誘導弾が自分に迫る | radar-warning-beep | 1 | — |
| exh | エネルギー枯渇 | sci-fi-barricade-power-loss + energy-shield-collapse(0.3) | 1 | Light Switch On Off.flac / qubodup (CC0-1.0); Squeaking tram departing.wav / dersinnsspace (CC0-1.0); Tapedeck open and closing / stecman (CC0-1.0) |

## そのまま使っている音(前の版から)

hitmark(当たりの合図)、kill(撃破の合図)、lowhp、ping、hover、ok、back、count、go、stamp、tally、score、amb(街の環境音)、jump、step。元の素材とクレジットは前の一覧のとおり(下に残す)

## 前の版の一覧

出どころ: https://github.com/LuminaBench/lumina-sfx (v1.5.0)。ライセンス: 個人・商用のゲームに組み込んで配布可、音のクレジット表記は不要。音の集まりそのものを素材集として再配布するのは不可。

| 名前 | 使う場面 | 元の音(Lumina SFX のID) | 録音のクレジット |
|---|---|---|---|
| rapid | 速射を撃つ | pulse-laser-burst | — |
| scatter | 散弾を撃つ | plasma-cannon-shot | — |
| homing | 誘導弾を撃つ | arcade-missile-compact-ignition-snap | Cannon Fires, Take 3, Quarter Speed, Debris / CHallSmith (CC0-1.0) |
| burst | 炸裂弾を撃つ | gravity-projector-shot | — |
| boom | 炸裂弾の爆発 | grenade-explosion | Firecracker Explosion / unfa (CC0-1.0); Concrete Breaks Several Denoised / loganzsound (CC0-1.0) |
| snipe | 狙撃を撃つ | clipped-energy-shot-in-a-tunnel | Squeaking tram departing.wav / dersinnsspace (CC0-1.0); Light Switch ON / OFF / FillSoko (CC0-1.0) |
| charge | 狙撃のため | capacitor-charge-up | — |
| slash | 刃を振る | energy-blade-swing | — |
| hitbody | 被弾 | bright-energy-impact-on-armor | Metal Hit Clang / dslrguide (CC0-1.0) |
| hitmark | 自分の弾が当たった合図 | hitmarker-cloth-and-sharp-tick | Normal click / Breviceps (CC0-1.0) |
| kill | 自分が倒した合図 | arcade-kill-confirm-padded-bass-punch | — |
| shblock | 盾で受けた | energy-shield-block | Car peels off / therisingorder (CC0-1.0); Wooden Chest Lid Latches Open.wav / The_Frisbee_of_Peace (CC0-1.0) |
| shon | 盾を張る | ceramic-shield-frame-connects | — |
| wall | 壁を出す | energy-blade-ignite | — |
| pad | 跳躍板で跳ぶ | magnetic-rail-ping | — |
| cloak | 隠密の入/切 | blink-teleport | — |
| dash | ダッシュ | brushed-metal-whip-cut | — |
| jump | ジャンプ | soft-air-whip-cut | — |
| step | 足音・着地(低めに) | concrete-footstep | concrete_17a_boots_walk.wav / sturmankin (CC0-1.0); SQUEEKY SNEAKERS ON TILE / klangfabrik (CC0-1.0) |
| reload | リロード | energy-rifle-hard-cell-reload-snap | SWITCH BUTTON PRESSING.wav / EricsSoundschmiede (CC0-1.0) |
| exh | 枯渇(自分)・撃破された音 | sci-fi-barricade-power-loss | Tapedeck open and closing / stecman (CC0-1.0) |
| lowhp | 体力が残りわずか | ceiling-detector-alert-isolated-pulse | Smoke alarm.wav / jess90 (CC0-1.0) |
| ping | 交戦の知らせ | signal-receiver-catches-a-ping | Normal click / Breviceps (CC0-1.0); microwave beep.wav / photogtony (CC0-1.0) |
| hover | メニューで指す | menu-focus-tap | — |
| ok | 決定 | menu-confirm-spring-detent | SWITCH BUTTON PRESSING.wav / EricsSoundschmiede (CC0-1.0) |
| back | 戻る | settings-back-suede-release | SWITCH BUTTON PRESSING.wav / EricsSoundschmiede (CC0-1.0) |
| count | 3・2・1 | hologram-scan-ping | — |
| go | 開始 | loadout-card-set-complete | A paper bag filled with tea 1 / fthgurdy (CC0-1.0); Page Flip / qubodup (CC0-1.0); SWITCH BUTTON PRESSING.wav / EricsSoundschmiede (CC0-1.0) |
| stamp | 結果の判子 | journal-objective-stamped-complete | buchklapp / opriema (CC0-1.0); Light Switch ON / OFF / FillSoko (CC0-1.0); Page Flip / qubodup (CC0-1.0) |
| tally | 結果の数え上げ | score-relay-chain-count | Ratchet Wrench Fast Multiple / Rudmer_Rotteveel (CC0-1.0); SWITCH BUTTON PRESSING.wav / EricsSoundschmiede (CC0-1.0); Explosion in a can / SamsterBirdies (CC0-1.0) |
| score | 自分のチームの得点 | score-relay-assist-tap | Ratchet Wrench Fast Multiple / Rudmer_Rotteveel (CC0-1.0); SWITCH BUTTON PRESSING.wav / EricsSoundschmiede (CC0-1.0) |
| amb | 街の環境音(ループ) | draft-across-an-empty-station-platform-sustained-current-loop | Whistling wind at marina / richwise (CC0-1.0) |

## 2026-12-03 追加(自作)
- `hitmark_0〜2.mp3`(当てたときのヒット音)と `dmg_0〜2.mp3`(自分が撃たれたときのダメージ音)は、`tools/synth_hit_dmg.py` で数式から合成した自作の音。素材は使っていない
- 上の自作の hitmark・hitsh・hitcrit・dmg は v36 で下の素材に置き換えた

## 2026-12-03 v36(素材から作成)
| 音 | 場面 | 使った素材 | 出典・条件 |
|---|---|---|---|
| hitmark | 体に当てた | tick_004(音の高さを3通り) | Kenney「Interface Sounds」(CC0) |
| hitsh | 盾に当てた | impactGlass_light_000〜002 | Kenney「Impact Sounds」(CC0) |
| hitcrit | 威力8以上を当てた | impactPunch_medium_001〜003 + impactBell_heavy_004 | Kenney「Impact Sounds」(CC0) |
| dmg | 自分が撃たれた | impactPunch_heavy_000/002/004 + glitch_002〜004 + explosionCrunch_000〜002 | Kenney「Impact Sounds」「Interface Sounds」「Sci-fi Sounds」(CC0) |

- 素材の zip は `rank/` 直下、出典と条件のまとめは `rank/sfx_src/README_素材の出典.md`
- SciFiUI1 と OpenGameArt の素材は今回は使っていない(SciFiUI1 は使う場合も、音素材集として再配布しないこと)
