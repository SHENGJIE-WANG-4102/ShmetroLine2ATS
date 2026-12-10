import type { FirstLastData } from '../../types';
import { HEADWAYS } from './line15';

/** 官网 15 号线逐站首末班（2026-12-11 抓取），含两端终到；West=紫竹高新区、East=顾村公园。
 * 无单列夜间短交路末班，lastG 留空；上海西站与 PIS 实拍 06:21/23:21、05:46/22:45 一致。 */
export const FIRST_LAST: FirstLastData['FIRST_LAST'] = [
  { station: '紫竹高新区', firstE: '05:30', firstW: '06:37', lastE: '22:30', lastW: '23:36', lastG: '' },
  { station: '永德路', firstE: '05:32', firstW: '06:35', lastE: '22:32', lastW: '23:34', lastG: '' },
  { station: '元江路', firstE: '05:36', firstW: '06:31', lastE: '22:36', lastW: '23:30', lastG: '' },
  { station: '双柏路', firstE: '05:39', firstW: '06:28', lastE: '22:39', lastW: '23:27', lastG: '' },
  { station: '曙建路', firstE: '05:40', firstW: '06:26', lastE: '22:40', lastW: '23:25', lastG: '' },
  { station: '景西路', firstE: '05:43', firstW: '06:24', lastE: '22:42', lastW: '23:23', lastG: '' },
  { station: '虹梅南路', firstE: '05:45', firstW: '06:22', lastE: '22:45', lastW: '23:21', lastG: '' },
  { station: '景洪路', firstE: '05:47', firstW: '06:19', lastE: '22:47', lastW: '23:19', lastG: '' },
  { station: '朱梅路', firstE: '05:49', firstW: '06:17', lastE: '22:49', lastW: '23:16', lastG: '' },
  { station: '罗秀路', firstE: '05:51', firstW: '06:15', lastE: '22:51', lastW: '23:15', lastG: '' },
  { station: '华东理工大学', firstE: '05:54', firstW: '06:13', lastE: '22:54', lastW: '23:12', lastG: '' },
  { station: '上海南站', firstE: '05:57', firstW: '06:10', lastE: '22:56', lastW: '23:10', lastG: '' },
  { station: '桂林公园', firstE: '05:59', firstW: '06:07', lastE: '22:59', lastW: '23:07', lastG: '' },
  { station: '桂林路', firstE: '06:01', firstW: '06:06', lastE: '23:01', lastW: '23:05', lastG: '' },
  { station: '吴中路', firstE: '06:03', firstW: '06:03', lastE: '23:03', lastW: '23:03', lastG: '' },
  { station: '姚虹路', firstE: '06:05', firstW: '06:01', lastE: '23:05', lastW: '23:01', lastG: '' },
  { station: '红宝石路', firstE: '06:08', firstW: '05:59', lastE: '23:07', lastW: '22:58', lastG: '' },
  { station: '娄山关路', firstE: '06:10', firstW: '05:56', lastE: '23:10', lastW: '22:56', lastG: '' },
  { station: '长风公园', firstE: '06:13', firstW: '05:54', lastE: '23:12', lastW: '22:53', lastG: '' },
  { station: '大渡河路', firstE: '06:15', firstW: '05:52', lastE: '23:14', lastW: '22:52', lastG: '' },
  { station: '梅岭北路', firstE: '06:17', firstW: '05:50', lastE: '23:16', lastW: '22:49', lastG: '' },
  { station: '铜川路', firstE: '06:19', firstW: '05:48', lastE: '23:18', lastW: '22:48', lastG: '' },
  { station: '上海西站', firstE: '06:21', firstW: '05:46', lastE: '23:21', lastW: '22:45', lastG: '' },
  { station: '武威东路', firstE: '06:23', firstW: '05:43', lastE: '23:23', lastW: '22:43', lastG: '' },
  { station: '古浪路', firstE: '06:25', firstW: '05:41', lastE: '23:25', lastW: '22:41', lastG: '' },
  { station: '祁安路', firstE: '06:28', firstW: '05:39', lastE: '23:27', lastW: '22:39', lastG: '' },
  { station: '南大路', firstE: '06:30', firstW: '05:37', lastE: '23:29', lastW: '22:37', lastG: '' },
  { station: '丰翔路', firstE: '06:31', firstW: '05:35', lastE: '23:31', lastW: '22:35', lastG: '' },
  { station: '锦秋路', firstE: '06:34', firstW: '05:33', lastE: '23:34', lastW: '22:33', lastG: '' },
  { station: '顾村公园', firstE: '06:37', firstW: '05:30', lastE: '23:36', lastW: '22:30', lastG: '' },
];

/** 官网工作日/双休日分时段间隔（2026-12-11）：早高峰核心段 3:00–3:40、晚高峰核心段 4:30；
 * 外段按官网分段值，平峰 8:00，双休日高峰 6:30。 */
export const LINE15_FIRST_LAST: FirstLastData = {
  FIRST_LAST, HQ_LATE_RUN: null, FIXED_LATE_TRAINS: [],
  OFFICIAL_HEADWAYS: {
    weekday: [
      { name: '早高峰往顾村公园', dir: 'DN', from: '07:20', to: '09:20',
        sections: [['ZZG', 'SBL', [360, 450]], ['SBL', 'GLU', [180, 220]], ['GLU', 'GCP', [180, 440]]] },
      { name: '早高峰往紫竹高新区', dir: 'UP', from: '07:20', to: '09:20',
        sections: [['ZZG', 'SBL', 450], ['SBL', 'GLU', 225], ['GLU', 'GCP', 225]] },
      { name: '平峰', from: '09:20', to: '16:30', sections: [['ZZG', 'GCP', HEADWAYS.offPeak]] },
      { name: '晚高峰', from: '16:30', to: '20:00',
        sections: [['ZZG', 'SBL', 540], ['SBL', 'GLU', 270], ['GLU', 'GCP', 360]] },
      { name: '其他时段', from: null, to: null, sections: [['ZZG', 'GCP', [420, 780]]] },
    ],
    weekend: [
      { name: '高峰', from: '07:00', to: '21:00', sections: [['ZZG', 'GCP', HEADWAYS.weekend]] },
      { name: '其他时段', from: null, to: null, sections: [['ZZG', 'GCP', [480, 900]]] },
    ],
  },
};
