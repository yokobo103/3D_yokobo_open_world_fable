// クエストチェーン: ニャビットの導きで研究基地を目指し、救助信号を送る
export const QUEST_CHAIN = [
  {
    id: 'intro',
    main: 'ニャビットの話を聞く',
    subs: [],
    dialogue: 'Dr.よこぼ、起きたニャ!? 着陸ポッドが嵐で流されて、ここは基地の南の荒野ニャ。まずは周囲をスキャンするニャ! (1キーでスキャナーを持って左クリック)',
    check: (g) => g.flags.scanned,
    onComplete: 'スキャン完了ニャ! 北のYKB研究基地までの地形データを取得したニャ。まずは物資集めニャ!',
  },
  {
    id: 'gather_ore',
    main: '青色鉱石を3個採集する',
    subs: [
      { text: '青色鉱石を採集', need: 3, count: (g) => g.player.inventory.ore || 0 },
    ],
    dialogue: 'この先の川沿いに、レア鉱石の反応があるニャ。青く光る結晶を探して、マルチツール(2キー)を持ってEキー長押しで採集ニャ!',
    check: (g) => (g.totalCollected.ore || 0) >= 3,
    onComplete: 'さすが所長ニャ! 青色鉱石はエネルギー源になるのニャ。',
  },
  {
    id: 'campfire',
    main: 'たき火を作って設置する',
    subs: [
      { text: '木材を集める', need: 3, count: (g) => Math.min(3, (g.totalCollected.wood || 0)) },
      { text: '石を集める', need: 2, count: (g) => Math.min(2, (g.totalCollected.stone || 0)) },
      { text: 'たき火をクラフトして設置', need: 1, count: (g) => g.world.campfires.length },
    ],
    dialogue: 'もうすぐ日が暮れるニャ…。夜は野生化した警備ドローンが徘徊して危険ニャ! 木と岩を採集して、クラフトメニュー(C)でたき火を作って設置(使用)するニャ。たき火の近くは安全だし、HPも回復するニャ。',
    check: (g) => g.world.campfires.length >= 1,
    onComplete: 'あったかいニャ〜。たき火のそばならドローンも近寄れないニャ。夜はここでしのぐニャ。',
  },
  {
    id: 'reach_base',
    main: 'YKB研究基地へ向かう (北へ)',
    subs: [
      { text: '基地までの距離', need: 0, count: (g) => Math.round(g.world.distToBase(g.player.pos)), unit: 'm' },
    ],
    dialogue: '準備ができたら北のYKB研究基地に向かうニャ! ミニマップの「Y」マークが目印ニャ。道中の物資コンテナや機械の残骸からスクラップも拾っておくと良いニャ。',
    check: (g) => g.world.distToBase(g.player.pos) < 42,
    onComplete: '基地に到着ニャ!! でも通信アンテナが嵐で壊れてるニャ…。救助を呼ぶには信号タワーを建てるしかないニャ!',
  },
  {
    id: 'build_tower',
    main: '信号タワーを建てて救助信号を送る',
    subs: [
      { text: '青色鉱石', need: 5, count: (g) => g.player.has('tower') ? 5 : (g.player.inventory.ore || 0) },
      { text: '木材', need: 5, count: (g) => g.player.has('tower') ? 5 : (g.player.inventory.wood || 0) },
      { text: 'ロープ (繊維3→ロープ1)', need: 2, count: (g) => g.player.has('tower') ? 2 : (g.player.inventory.rope || 0) },
      { text: 'スクラップ', need: 3, count: (g) => g.player.has('tower') ? 3 : (g.player.inventory.scrap || 0) },
      { text: '光る台座に設置する', need: 1, count: (g) => g.world.towerPlaced ? 1 : 0 },
    ],
    dialogue: '信号タワーの設計図を送るニャ。材料を集めてクラフトしたら、基地の光る台座のそばで使用して設置ニャ! 材料: 青色鉱石x5・木材x5・ロープx2・スクラップx3',
    check: (g) => g.world.towerPlaced,
    onComplete: '信号発信成功ニャーーー!!! 救助シャトルがこっちに向かってるニャ! Dr.よこぼ、やったニャ!!',
  },
];

export class QuestManager {
  constructor(game) {
    this.game = game;
    this.index = 0;
    this.completedAll = false;
    this.dialogueShownFor = -1;
  }

  get current() { return QUEST_CHAIN[this.index] || null; }

  update() {
    const g = this.game;
    const q = this.current;
    if (!q) return;

    // クエスト開始時のダイアログ
    if (this.dialogueShownFor !== this.index) {
      this.dialogueShownFor = this.index;
      g.ui.showDialogue(q.dialogue, 12);
      g.nyabit.setMood('happy', 2.5);
      g.sfx.play('nyabit');
    }

    if (q.check(g)) {
      g.ui.showDialogue(q.onComplete, 9);
      g.ui.toast(`クエスト達成: ${q.main}`);
      g.sfx.play('quest');
      g.nyabit.setMood('happy', 4);
      g.player.gainXp(40);
      this.index++;
      if (this.index >= QUEST_CHAIN.length) {
        this.completedAll = true;
        g.onVictory();
      }
    }
  }
}
