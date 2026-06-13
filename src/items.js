// アイテム定義とクラフトレシピ
export const ITEMS = {
  scanner:    { id: 'scanner',    name: 'スキャナー',   icon: '📡', desc: '周囲の資源を探知する (右クリック/Q)', stack: 1 },
  multitool:  { id: 'multitool',  name: 'マルチツール', icon: '🔧', desc: '採集と攻撃に使う研究用ツール', stack: 1 },
  ore:        { id: 'ore',        name: '青色鉱石',     icon: '💎', desc: 'クレアス特有のエネルギー鉱石。ほのかに光る', stack: 99 },
  wood:       { id: 'wood',       name: '木材',         icon: '🪵', desc: '加工しやすい木材', stack: 99 },
  stone:      { id: 'stone',      name: '石',           icon: '🪨', desc: '丈夫な石材', stack: 99 },
  fiber:      { id: 'fiber',      name: '繊維',         icon: '🌿', desc: '丈夫な植物繊維。ロープの材料', stack: 99 },
  berry:      { id: 'berry',      name: 'ベリー',       icon: '🍓', desc: '食べると満腹度+15 (使用で食べる)', stack: 99, food: 15 },
  ration:     { id: 'ration',     name: '携帯食料',     icon: '🥫', desc: '満腹度+45を回復する研究員の味方', stack: 20, food: 45 },
  scrap:      { id: 'scrap',      name: 'スクラップ',   icon: '⚙️', desc: '機械部品の残骸。クラフトに使う', stack: 99 },
  rope:       { id: 'rope',       name: 'ロープ',       icon: '🪢', desc: '繊維をより合わせたロープ', stack: 20 },
  repairkit:  { id: 'repairkit',  name: '修理キット',   icon: '🧰', desc: '使用するとHP+50回復', stack: 10 },
  campfire:   { id: 'campfire',   name: 'たき火',       icon: '🔥', desc: '設置すると暖がとれ、夜の安全地帯になる', stack: 5, placeable: true },
  light:      { id: 'light',      name: 'ライト',       icon: '🔦', desc: '使用で携帯ライトをON/OFF', stack: 1 },
  tower:      { id: 'tower',      name: '信号タワー',   icon: '🗼', desc: '基地の台座に設置して救助信号を送る', stack: 1, placeable: true },
};

export const RECIPES = [
  { id: 'rope',      out: 'rope',      n: 1, cost: { fiber: 3 } },
  { id: 'campfire',  out: 'campfire',  n: 1, cost: { wood: 3, stone: 2 } },
  { id: 'ration',    out: 'ration',    n: 1, cost: { berry: 3 } },
  { id: 'repairkit', out: 'repairkit', n: 1, cost: { scrap: 2, rope: 1 } },
  { id: 'light',     out: 'light',     n: 1, cost: { ore: 1, scrap: 1 } },
  { id: 'tower',     out: 'tower',     n: 1, cost: { ore: 5, wood: 5, rope: 2, scrap: 3 } },
];

// ホットバーの並び(ゴールイメージ準拠)
export const HOTBAR_ORDER = [
  'scanner', 'multitool', 'repairkit', 'ration', 'berry', 'ore', 'campfire', 'tower',
];
