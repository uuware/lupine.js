import type { Texts } from 'lupine.native.components';

// The Chinese texts of the game (English is in the code). The settings pages bring their own.
export const zhHans: Texts = {
  home: { daily: '每日挑战', levels: '关卡' },
  play: {
    level: '第 {n} 关', tiles: '剩余', time: '时间', stars: '星级', cleared: '清空了', next: '下一关', levels: '关卡',
    full: '槽位满了', revive: '分享给朋友，继续', again: '再来一次', undo: '撤回', shuffle: '洗牌', aside: '移出', restart: '重来',
  },
  help: {
    take_title: '拿一张牌', take: '点一张上面没有压着别的牌的牌，它就进到下面的槽里。暗的牌被别的牌压着。',
    three_title: '三张一样', three: '槽里三张一样的会消掉。槽里七个位置都满了，就输了。',
    tools_title: '道具', tools: '撤回把最后一张放回去；洗牌打乱牌面上的图案；移出把槽里的三张放到槽上面，以后还能再拿。不用道具通关得三颗星。',
    daily_title: '每天一关', daily: '每日挑战每天都不一样，所有人同一天玩的是同一关。槽满了的时候，分享一次可以清出三个位置。',
  },
};
