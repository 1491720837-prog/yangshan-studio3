// 由「数值配表／配表转换.html」导出。航程单位为标准航速下的航行秒。
window.SAIL_CONFIG = {
  "version": 1,
  "motion": {
    "baseKnots": 16, "laneSpeed": 3, "steadySpeed": 0.75, "immunity": 1,
    "leadIn": 5, "leadOut": 5, "hitRadius": 0.52, "maxDamageRate": 0.90,
    "intactBelow": 0.10, "severeFrom": 0.30, "deadZone": 5, "fullTilt": 20
  },
  "events": {
    "reef":  {"name":"礁石", "points":10, "steadyPoints":10, "speed":0.65, "duration":1,   "pull":0},
    "white": {"name":"白浪带", "points":6, "steadyPoints":2,  "speed":1,    "duration":0,   "pull":0},
    "eddy":  {"name":"旋涡", "points":8, "steadyPoints":8,    "speed":1,    "duration":0.8, "pull":0.6},
    "boost": {"name":"顺流浪脊", "points":0, "steadyPoints":0,"speed":1.2,  "duration":2,   "pull":0}
  },
  "routes": [
    {"id":"singapore","port":"新加坡","name":"远洋缓行线","difficulty":"简单","seconds":60,"groups":8,"warning":2,"freight":34,"doubleChance":0,
     "market":{"glycerin":1.2,"oil":1.2,"slurry":1.2}},
    {"id":"yokohama","port":"横滨","name":"沿海常规线","difficulty":"中等","seconds":120,"groups":22,"warning":1.6,"freight":24,"doubleChance":0.25,
     "market":{"shrimp":1.2}},
    {"id":"busan","port":"釜山","name":"近海快线","difficulty":"困难","seconds":180,"groups":42,"warning":1.2,"freight":16,"doubleChance":0.45,
     "market":{"bed":1.25,"pump":1.25,"gear":1.25}}
  ],
  "boxes": {
    "dry":{"name":"普通干货箱","fee":6,"collision":1,"agility":1,"drift":0,"preset":["cloth","blocks","cup","gear"]},
    "reefer":{"name":"冷藏箱","fee":16,"collision":1,"agility":1,"drift":0,"preset":["shrimp","shrimp","yogurt","basil"]},
    "tank":{"name":"罐式箱","fee":12,"collision":1.1,"agility":1,"drift":0.2,"preset":["oil","oil","oil","oil"]},
    "flat":{"name":"框架箱","fee":20,"collision":1.15,"agility":0.85,"drift":0,"preset":["bed","pump","gear","bed"]}
  },
  "cargo":{
    "cloth":{"name":"棉布卷","base":60,"cost":30,"fragility":0.75,"fit":{"dry":1.5,"reefer":1,"flat":0.5}},
    "blocks":{"name":"积木","base":65,"cost":32,"fragility":0.75,"fit":{"dry":1.5,"reefer":1,"flat":0.5}},
    "shrimp":{"name":"冰鲜虾","base":80,"cost":42,"fragility":1,"fit":{"dry":0.5,"reefer":1.5}},
    "yogurt":{"name":"酸奶","base":60,"cost":32,"fragility":1.25,"fit":{"dry":0.5,"reefer":1.5}},
    "basil":{"name":"罗勒苗","base":60,"cost":26,"fragility":1.25,"fit":{"dry":1,"reefer":0.5,"flat":0.5}},
    "cup":{"name":"陶杯","base":70,"cost":35,"fragility":1.25,"fit":{"dry":1.25,"reefer":1,"flat":0.5}},
    "glycerin":{"name":"工业甘油","base":75,"cost":37,"fragility":1,"fit":{"tank":1.5}},
    "oil":{"name":"植物油","base":78,"cost":39,"fragility":1,"fit":{"tank":1.5}},
    "slurry":{"name":"水性浆料","base":82,"cost":41,"fragility":1.1,"fit":{"tank":1.5}},
    "bed":{"name":"机床底座","base":98,"cost":56,"fragility":1.2,"fit":{"flat":1.5}},
    "pump":{"name":"冷却泵组","base":92,"cost":50,"fragility":1.15,"fit":{"flat":1.5}},
    "gear":{"name":"齿轮箱","base":78,"cost":43,"fragility":1,"fit":{"dry":1,"reefer":0.75,"flat":1.25}}
  }
};
