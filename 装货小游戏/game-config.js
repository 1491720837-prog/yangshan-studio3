(function (root, factory) {
  const config = factory();
  if (typeof module === 'object' && module.exports) module.exports = config;
  else root.PortConfig = config;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const goods = {};
  const rows = [
    ['cotton', '棉布卷', 60, 30, 1.5, 1, 0, 0.5],
    ['blocks', '积木', 65, 32, 1.5, 1, 0, 0.5],
    ['shrimp', '冰鲜虾', 80, 42, 0.5, 1.5, 0, 0],
    ['yogurt', '酸奶', 60, 32, 0.5, 1.5, 0, 0],
    ['basil', '罗勒苗', 60, 26, 1, 0.5, 0, 0.5],
    ['cups', '陶杯', 70, 35, 1.25, 1, 0, 0.5],
    ['glycerin', '工业甘油', 75, 37, 0, 0, 1.5, 0],
    ['oil', '植物油', 78, 39, 0, 0, 1.5, 0],
    ['slurry', '水性浆料', 82, 41, 0, 0, 1.5, 0],
    ['base', '机床底座', 98, 56, 0, 0, 0, 1.5],
    ['pump', '冷却泵组', 92, 50, 0, 0, 0, 1.5],
    ['gears', '齿轮箱', 78, 43, 1, 0.75, 0, 1.25]
  ];
  rows.forEach(([id, name, value, cost, dry, reefer, tank, flat]) => {
    goods[id] = { id, name, value, cost, multipliers: { dry, reefer, tank, flat }, image: `assets/goods/${id}.svg` };
  });

  return {
    game: {
      duration: 45,
      capacity: 10,
      refillDelay: 300,
      shelfCount: 9,
      positionsPerShelf: 3,
      initialGroups: 6,
      refillWeights: { high: 50, normal: 25, low: 15, forbidden: 10 }
    },
    containers: {
      dry: {
        id: 'dry', name: '普通干货箱', rarity: 'N', probability: 0.40,
        ability: '防风防雨 · 运送日常干货', recommended: ['cotton', 'blocks', 'cups'],
        unsuitable: '散装液料、机床底座与冷却泵组',
        description: '原来我是普通干货箱！棉布、积木和陶杯，都能在我的怀抱里安稳远行。需要温控的鲜货，只能折价运输。',
        image: 'assets/containers/dry.svg'
      },
      reefer: {
        id: 'reefer', name: '冷藏箱', rarity: 'R', probability: 0.25,
        ability: '低温保鲜 · 守护鲜食品质', recommended: ['shrimp', 'yogurt'],
        unsuitable: '散装液料、机床底座与冷却泵组',
        description: '原来我是冷藏集装箱！我能够保持低温，让冰鲜食品跨越海洋。不过，那些怕冷的货物可不适合我。',
        image: 'assets/containers/reefer.svg'
      },
      tank: {
        id: 'tank', name: '罐式箱', rarity: 'R', probability: 0.20,
        ability: '密闭罐体 · 专运同一种液料', recommended: ['glycerin', 'oil', 'slurry'],
        unsuitable: '所有固体货物；锁定介质后也不混装其他液料',
        description: '原来我是罐式集装箱！第一批液料会决定我这次的运输介质。专心装好同一种液料，才能安全出发。',
        image: 'assets/containers/tank.svg'
      },
      flat: {
        id: 'flat', name: '框架箱', rarity: 'SR', probability: 0.15,
        ability: '开放框架 · 承载大型机械', recommended: ['base', 'pump', 'gears'],
        unsuitable: '冰鲜虾、酸奶与散装液料',
        description: '原来我是框架集装箱！我没有封闭的箱壁，最擅长托住沉甸甸的机床和泵组，让大块头也能远行。',
        image: 'assets/containers/flat.svg'
      }
    },
    goods
  };
});
