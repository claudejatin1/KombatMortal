// Fighting stances: the pose every attack grows out of and returns to, plus how each fighter breathes and moves.
import { pose } from '../AnimationManager.js';
const st = (o) => pose(null, o);
export const STANCE = {
  masaru:  st({ hp: [-.02, -.12, 0], hr: [7, 36, 0], sp: [7, -8, 0], hd: [6, -4, 0], lf: [.36, 0, -.11], rf: [-.36, 0, .14], lt: [0, 8, 0], rt: [14, 60, 0], rh: [.50, -.40, .02], w: [-7, 40, 0], wo: 1, tw: 1, lc: 1, rc: 1, re: 8, le: 6, angry: .35 }),
  veska:   st({ hp: [-.02, -.23, 0], hr: [18, 50, 0], sp: [12, -16, 0], hd: [6, -6, 4], lf: [.42, 0, -.15], rf: [-.44, 0, .18], lt: [6, 12, 0], rt: [30, 66, 0], lh: [.66, -.16, -.10], rh: [.26, -.10, .42], le: 22, re: 44, v: [18, 62, 40], w: [24, 34, 0], vo: 1, wo: 1, lc: 1, rc: 1, angry: .3 }),
  rhakor:  st({ hp: [0, -.12, 0], hr: [10, 36, 0], sp: [12, -8, 0], hd: [10, -2, 0], lf: [.33, 0, -.14], rf: [-.34, 0, .18], lt: [0, 12, 0], rt: [20, 58, 0], lh: [.58, -.02, -.12], rh: [.36, -.06, .20], lb: [0, 62], rb: [0, 62], le: 12, re: 16, lc: 1, rc: 1, angry: .75 }),
  bodhan:  st({ hp: [-.10, -.17, 0], hr: [0, 44, 0], sp: [3, -10, 0], hd: [3, -2, 0], lf: [.34, 0, -.08], rf: [-.30, 0, .13], lt: [26, 8, 0], rt: [0, 66, 0], lh: [.80, .02, -.06], rh: [.34, -.34, .10], lb: [58, 30], rb: [50, 60], le: 4, re: 22, lc: .10, rc: .12 }),
  durgan:  st({ hp: [0, -.11, 0], hr: [12, 28, 0], sp: [13, -4, 0], hd: [12, 0, 0], lf: [.32, 0, -.20], rf: [-.32, 0, .24], lt: [0, 6, 0], rt: [8, 48, 0], lh: [.60, -.36, -.34], rh: [.42, -.40, .46], lb: [0, 70], rb: [0, 70], le: 40, re: 44, lc: .95, rc: .95, angry: .6 }),
  eira:    st({ hp: [-.03, -.07, 0], hr: [3, 42, 0], sp: [2, -8, 0], hd: [4, -3, -2], lf: [.30, 0, -.09], rf: [-.30, 0, .11], lt: [4, 10, 0], rt: [16, 62, 0], rh: [.18, -.62, .34], w: [158, 58, 180], wo: 1, tw: 1, lc: 1, rc: 1, le: 24, re: 20 }),
  oyara:   st({ hp: [-.04, -.13, 0], hr: [5, 48, 0], sp: [5, -10, 0], hd: [2, -6, 0], lf: [.40, 0, -.10], rf: [-.38, 0, .14], lt: [0, 8, 0], rt: [14, 66, 0], rh: [-.02, -.40, .34], w: [-7, 13, 90], wo: 1, tw: 1, lc: 1, rc: 1, le: 14, re: 34, angry: .2 }),
  malvorn: st({ hp: [-.04, -.05, 0], hr: [-1, 34, 0], sp: [3, -4, 0], hd: [6, -2, 0], lf: [.30, 0, -.13], rf: [-.30, 0, .16], lt: [0, 10, 0], rt: [8, 54, 0], rh: [.22, -.70, .42], w: [14, -28, 0], wo: 1, lh: [.56, -.34, -.16], lb: [16, 150], lc: .22, rc: 1, le: 18, re: 26, angry: .55 }),
};
// rate: breaths per second, amp: metres of bob, sway: hand drift, bounce: light-footed hop
export const IDLE = {
  masaru: { rate: .42, amp: .012, sway: .012, bounce: 0 }, veska: { rate: .95, amp: .016, sway: .030, bounce: .020 }, rhakor: { rate: 1.05, amp: .014, sway: .034, bounce: .028 }, bodhan: { rate: .34, amp: .018, sway: .036, bounce: 0 },
  durgan: { rate: .36, amp: .020, sway: .022, bounce: 0 }, eira: { rate: .30, amp: .012, sway: .010, bounce: 0 }, oyara: { rate: .55, amp: .013, sway: .012, bounce: .008 }, malvorn: { rate: .28, amp: .010, sway: .020, bounce: 0 },
};
