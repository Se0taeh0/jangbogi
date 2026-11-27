'use strict';
/* 영어 표시 이름. 자료(data/)에는 한국어 이름만 있어서 화면 표시용으로만 쓴다.
   여기에 없는 값은 한국어 그대로 보여 준다. */
const NAMES_EN = {
  facility: {
    'yeongju-monorail': 'Yeongju-dong Oreumgil Monorail',
    'yeongju-inclined': 'Yeongju-dong Hillside Inclined Elevator',
    'yeongju-urbancore': 'Yeongju Oreumgil Elevator (Urban Core)',
    'choryang-168': 'Choryang 168 Stairs Sky Road (Inclined Elevator)',
    'jwacheon-1': 'Jwacheon-dong Inclined Elevator, Section 1',
    'jwacheon-2': 'Jwacheon-dong Inclined Elevator, Section 2',
    'somang-monorail': 'Somang Stairs Monorail',
    'cheonma-haneulgil': 'Cheonma Sky Road Elevator',
    'hocheon': 'Hocheon Village Inclined Elevator',
    'goejeong': 'Goejeong-dong Hillside Inclined Elevator (No. 1 and 2)',
    'goundeul': 'Goundeul Public Parking Lot Elevator',
  },
  gu: {
    '중구': 'Jung-gu',
    '동구': 'Dong-gu',
    '서구': 'Seo-gu',
    '부산진구': 'Busanjin-gu',
    '사하구': 'Saha-gu',
  },
  dong: {
    '영주동': 'Yeongju-dong',
    '초량동': 'Choryang-dong',
    '좌천동': 'Jwacheon-dong',
    '동대신동2가': 'Dongdaesin-dong 2-ga',
    '남부민동': 'Nambumin-dong',
    '범천동': 'Beomcheon-dong',
    '괴정동': 'Goejeong-dong',
    '서대신동': 'Seodaesin-dong',
  },
  type: {
    '모노레일': 'Monorail',
    '경사형 엘리베이터': 'Inclined elevator',
    '수직 엘리베이터': 'Vertical elevator',
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = { NAMES_EN };
