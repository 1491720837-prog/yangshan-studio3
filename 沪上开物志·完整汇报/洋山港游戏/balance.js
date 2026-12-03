// 本文件由策划目录内的 Excel 配表导出。
window.YANGSHAN_BALANCE = {
  "initialStats": {
    "progress": 50,
    "stability": 50,
    "team": 50,
    "service": 50
  },
  "readyBase": 435,
  "targetMinute": 810,
  "options": {
    "careful": {
      "id": "careful",
      "round": 1,
      "label": "先开一组设备",
      "delta": {
        "progress": -6,
        "stability": 8,
        "team": 2,
        "service": -4
      },
      "minutes": 20
    },
    "parallel": {
      "id": "parallel",
      "round": 1,
      "label": "两组并行",
      "delta": {
        "progress": 9,
        "stability": -4,
        "team": -5,
        "service": 5
      },
      "minutes": 0
    },
    "standard": {
      "id": "standard",
      "round": 2,
      "label": "按队列转运",
      "delta": {
        "progress": 5,
        "stability": 3,
        "team": 4,
        "service": -3
      },
      "minutes": 15
    },
    "priority": {
      "id": "priority",
      "round": 2,
      "label": "优先衔接水泵箱",
      "delta": {
        "progress": -3,
        "stability": -2,
        "team": -3,
        "service": 5
      },
      "minutes": 0
    },
    "early": {
      "id": "early",
      "round": 3,
      "label": "先发水泵箱预报",
      "delta": {
        "progress": 0,
        "stability": -3,
        "team": -2,
        "service": 6
      },
      "minutes": 0
    },
    "complete": {
      "id": "complete",
      "round": 3,
      "label": "核齐全船后发报",
      "delta": {
        "progress": 0,
        "stability": 5,
        "team": 4,
        "service": -3
      },
      "minutes": 20
    },
    "direct": {
      "id": "direct",
      "round": 4,
      "label": "等恢复直达班",
      "delta": {
        "progress": 0,
        "stability": 4,
        "team": 3,
        "service": -2
      },
      "minutes": 0
    },
    "transfer": {
      "id": "transfer",
      "round": 4,
      "label": "改订中转班",
      "delta": {
        "progress": 0,
        "stability": -2,
        "team": -3,
        "service": 4
      },
      "minutes": 0
    }
  },
  "routes": {
    "direct": {
      "cutoff": 510,
      "arrival": 790,
      "lateArrival": 1030,
      "label": "恢复直达",
      "transfers": 0
    },
    "transfer": {
      "cutoff": 465,
      "arrival": 700,
      "lateArrival": 920,
      "label": "经支线中转",
      "transfers": 1
    }
  },
  "exhibits": {
    "crane": {
      "label": "岸桥复核",
      "stat": "stability",
      "max": 5
    },
    "agv": {
      "label": "无人运输车调度",
      "stat": "progress",
      "max": 5
    },
    "route": {
      "label": "航线资料",
      "stat": "service",
      "max": 5
    }
  }
};

(function () {
  'use strict';
  const cfg = window.YANGSHAN_BALANCE;
  const keys = Object.keys(cfg.initialStats);
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  function clock(minute) {
    return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
  }
  function evaluate(choices = [], exhibits = []) {
    const stats = { ...cfg.initialStats };
    const grants = new Map();
    const consumed = new Set();
    for (const item of exhibits) {
      const id = typeof item === 'string' ? item : item?.id;
      const start = typeof item === 'string' ? 0 : item?.fromRound;
      if (owns(cfg.exhibits, id) && Number.isInteger(start) && start >= 0 && start <= 4) {
        grants.set(id, Math.min(grants.get(id) ?? start, start));
      }
    }
    let readyMinute = cfg.readyBase;
    let ending = null;
    const steps = [];
    choices.forEach((id, index) => {
      const option = cfg.options[id];
      if (!owns(cfg.options, id) || option.round !== index + 1) throw new Error('回合选项顺序有误：' + id);
      const delta = { ...option.delta };
      const buffs = [];
      for (const [buffId, buff] of Object.entries(cfg.exhibits)) {
        if (!grants.has(buffId) || grants.get(buffId) > index || consumed.has(buffId) || delta[buff.stat] >= 0) continue;
        delta[buff.stat] += Math.min(-delta[buff.stat], buff.max);
        consumed.add(buffId);
        buffs.push(buffId);
      }
      for (const key of keys) {
        const value = Math.min(100, Math.max(0, stats[key] + delta[key]));
        delta[key] = value - stats[key];
        stats[key] = value;
      }
      readyMinute += option.minutes;
      steps.push({ id, stats: { ...stats }, delta, buffs, readyMinute });
      if (index === 3) {
        const route = cfg.routes[id];
        const caught = readyMinute <= route.cutoff;
        const arrivalMinute = caught ? route.arrival : route.lateArrival;
        ending = {
          route: id, code: caught ? id : id + '-late', caught,
          readyMinute, cutoffMinute: route.cutoff, arrivalMinute,
          transfers: route.transfers, targetMinute: cfg.targetMinute, onTime: arrivalMinute <= cfg.targetMinute
        };
      }
    });
    const remainingBuffs = [...grants.keys()].filter(id => grants.get(id) <= choices.length && !consumed.has(id));
    return { stats, readyMinute, steps, remainingBuffs, ending };
  }
  window.YangshanRules = Object.freeze({ evaluate, clock });
})();
