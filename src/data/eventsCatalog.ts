import type { EventDefinition, RunTelemetry } from '../types';

export const TOTAL_EVENTS_COUNT = 36;

export const EVENTS_CATALOG: EventDefinition[] = [
  // ================= ZONE A: 0〜25m 【大惨事・天変地異ゾーン】 =================
  {
    id: 'E01',
    number: 1,
    title: '怒涛の12台玉突き大渋滞',
    subtitle: '後続車の連続追突で崖まで押し出し',
    description: 'スタート直後にビビって急停止した結果、後ろを走っていたトラック・タクシー・バスが次々と追突！100m先の断崖まで律儀に押し出された。',
    hint: '0.8〜3.5m（スタート直後）で停止する',
    category: 'zone_a_mega',
    pacing: 'instant_shock',
    minMeters: 0.8,
    maxMeters: 3.5,
    pauseDurationSec: 0.55,
    iconType: 'cars',
  },
  {
    id: 'E02',
    number: 2,
    title: '怪鳥コンドルの即日配達',
    subtitle: '巨大な怪鳥に掴まれ崖の上空で投下',
    description: '道路に巨大な影が差した瞬間、伝説級の巨大コンドルが急降下！愛車ごとガッチリ鷲掴みにされ、丁寧に崖の真上まで運ばれてからポイ捨てされた。',
    hint: '3.5m〜7.0m付近で停止する',
    category: 'zone_a_mega',
    pacing: 'creeping_dread',
    minMeters: 3.5,
    maxMeters: 7.0,
    pauseDurationSec: 0.9,
    iconType: 'bird',
  },
  {
    id: 'E03',
    number: 3,
    title: '動く歩道ハイウェイ',
    subtitle: '道路が突然ベルトコンベア化して強制出荷',
    description: '工場のブザーが鳴り響いたかと思うと、アスファルトに黄色い矢印が点灯！道路全体が超高速ベルトコンベアへと変貌し、サイドブレーキも虚しく出荷された。',
    hint: '7.0m〜10.5m付近で停止する',
    category: 'zone_a_mega',
    pacing: 'creeping_dread',
    minMeters: 7.0,
    maxMeters: 10.5,
    pauseDurationSec: 0.85,
    iconType: 'conveyor',
  },
  {
    id: 'E04',
    number: 4,
    title: '巨大モグラのアッパーカット',
    subtitle: '地中から現れた巨大モグラに打ち上げられる',
    description: 'ヘルメットを被った超巨大モグラが道路の真下からド派手に突き上げ！車は美しい放物線を描いて大空を舞い、そのまま100m先の谷底へホールインワン。',
    hint: '10.5m〜14.0m付近で停止する',
    category: 'zone_a_mega',
    pacing: 'instant_shock',
    minMeters: 10.5,
    maxMeters: 14.0,
    pauseDurationSec: 0.75,
    iconType: 'mole',
  },
  {
    id: 'E05',
    number: 5,
    title: 'ピンポイント後方隕石',
    subtitle: '背後に落下した隕石の爆風で吹き飛ぶ',
    description: '「余裕で止まれた！」と胸を撫で下ろした直後、すぐ後方の道路に燃え盛る小惑星が直撃！大爆発の衝撃波で木の葉のように谷へ吹き飛ばされた。',
    hint: '14.0m〜17.5m付近で停止する',
    category: 'zone_a_mega',
    pacing: 'relief_betrayal',
    minMeters: 14.0,
    maxMeters: 17.5,
    pauseDurationSec: 1.05,
    iconType: 'meteor',
  },
  {
    id: 'E06',
    number: 6,
    title: '電磁石ヘリのバッテリー切れ',
    subtitle: '巨大磁石ヘリに吊り上げられ崖上で電源喪失',
    description: '巨大なU字磁石をぶら下げたヘリコプターが飛来し、車をガチャンと吸着！そのまま渓谷の上へ旋回したところで、まさかの充電切れを起こした。',
    hint: '17.5m〜21.0m付近で停止する',
    category: 'zone_a_mega',
    pacing: 'chain_reaction',
    minMeters: 17.5,
    maxMeters: 21.0,
    pauseDurationSec: 0.8,
    iconType: 'heli',
  },
  {
    id: 'E07',
    number: 7,
    title: '幻の渓谷暴走機関車',
    subtitle: '突如出現した踏切と蒸気機関車に弾き飛ばされる',
    description: '何もない砂漠の一本道に突然「カンカンカン！」と踏切が出現！次の瞬間、横合いから猛スピードの蒸気機関車が突っ込み、崖まで豪快にホームラン。',
    hint: '21.0m〜25.0m付近で停止する',
    category: 'zone_a_mega',
    pacing: 'instant_shock',
    minMeters: 21.0,
    maxMeters: 25.0,
    pauseDurationSec: 0.7,
    iconType: 'train',
  },

  // ================= ZONE B: 25〜50m 【理不尽インフラ・大自然ゾーン】 =================
  {
    id: 'E08',
    number: 8,
    title: '絶壁シーソーハイウェイ',
    subtitle: '道路全体がシーソーのように傾いて滑落',
    description: '道路の下から巨大な三角形の支点がせり出し、100mの舗装路そのものが巨大シーソーに！ギィィ…と無情に崖側へ傾き、滑り台のように転落した。',
    hint: '25.0m〜28.5m付近で停止する',
    category: 'zone_b_nature',
    pacing: 'creeping_dread',
    minMeters: 25.0,
    maxMeters: 28.5,
    pauseDurationSec: 0.95,
    iconType: 'seesaw',
  },
  {
    id: 'E09',
    number: 9,
    title: 'モフモフ羊の大移動',
    subtitle: '押し寄せる羊の大群に流されて崖下へ',
    description: '遠くから「メェェェ！」の大合唱と共にモフモフの羊の大群が怒涛のラッシュ！車は白い毛玉の濁流に揉まれながら、なす術なく崖から押し流された。',
    hint: '28.5m〜32.0m付近で停止する',
    category: 'zone_b_nature',
    pacing: 'creeping_dread',
    minMeters: 28.5,
    maxMeters: 32.0,
    pauseDurationSec: 0.85,
    iconType: 'sheep',
  },
  {
    id: 'E10',
    number: 10,
    title: '超高圧・間欠泉ウォッシュ',
    subtitle: '車の真下から噴き出した間欠泉で打ち上げ',
    description: 'アスファルトの隙間から白い湯気がシューッと噴出した直後、大迫力の間欠泉が大噴火！下回り洗浄ついでに成層圏近くまで打ち上げられ谷へ落ちた。',
    hint: '32.0m〜35.5m付近で停止する',
    category: 'zone_b_nature',
    pacing: 'relief_betrayal',
    minMeters: 32.0,
    maxMeters: 35.5,
    pauseDurationSec: 1.0,
    iconType: 'geyser',
  },
  {
    id: 'E11',
    number: 11,
    title: '無慈悲な違法駐車撤去班',
    subtitle: '道路工事のショベルカーに崖へ撤去される',
    description: 'ホイッスルを鳴らしながら黄色い重機が登場！「ここは駐停車禁止だよ！」と言わんばかりにバケットで丁寧にすくい上げ、崖の向こうへ不法投棄された。',
    hint: '35.5m〜39.0m付近で停止する',
    category: 'zone_b_nature',
    pacing: 'chain_reaction',
    minMeters: 35.5,
    maxMeters: 39.0,
    pauseDurationSec: 0.9,
    iconType: 'bulldozer',
  },
  {
    id: 'E12',
    number: 12,
    title: '大地が巨大なベロだった件',
    subtitle: '道路がピンク色の巨大な舌に変わり弾き飛ばす',
    description: 'アスファルトが突如ぷにぷにのピンク色に変色し、崖の岩肌に巨大な目玉が開眼！べろんと巻き上がった大地の舌にペッと谷底へ弾き出された。',
    hint: '39.0m〜42.5m付近で停止する',
    category: 'zone_b_nature',
    pacing: 'creeping_dread',
    minMeters: 39.0,
    maxMeters: 42.5,
    pauseDurationSec: 0.95,
    iconType: 'tongue',
  },
  {
    id: 'E13',
    number: 13,
    title: '断崖ボウリング・ストライク',
    subtitle: '巨大ボウリングのピンに混ざってストライク転落',
    description: '空から巨大な白いボウリングピンが車の周囲にズドンと整列！後方から転がってきたビル並みの黒球に快音と共に弾き飛ばされ、見事ストライク！',
    hint: '42.5m〜46.0m付近で停止する',
    category: 'zone_b_nature',
    pacing: 'chain_reaction',
    minMeters: 42.5,
    maxMeters: 46.0,
    pauseDurationSec: 0.8,
    iconType: 'bowling',
  },
  {
    id: 'E14',
    number: 14,
    title: '気まぐれ砂漠ツイスター',
    subtitle: '超局地的な竜巻に巻き上げられ崖の外へ放出',
    description: 'タンブルウィードを巻き込んだ砂塵の竜巻が車めがけて直進！コマのようにグルグル回転しながら宙へ吸い上げられ、綺麗に崖の向こうへ放り投げられた。',
    hint: '46.0m〜50.0m付近で停止する',
    category: 'zone_b_nature',
    pacing: 'creeping_dread',
    minMeters: 46.0,
    maxMeters: 50.0,
    pauseDurationSec: 0.85,
    iconType: 'tornado',
  },

  // ================= ZONE C: 50〜75m 【シュール遭遇・連鎖コントゾーン】 =================
  {
    id: 'E15',
    number: 15,
    title: '確率機UFOのアーム抜け',
    subtitle: 'UFOに吸い上げられるが崖上で雑に落とされる',
    description: '銀色の空飛ぶ円盤が頭上に飛来し、トラクタービームと巨大クレーンアームで車をキャッチ！…しかしゲーセンの確率機よろしく崖の真上で無情にポロリ。',
    hint: '50.0m〜53.5m付近で停止する',
    category: 'zone_c_surreal',
    pacing: 'relief_betrayal',
    minMeters: 50.0,
    maxMeters: 53.5,
    pauseDurationSec: 0.95,
    iconType: 'ufo',
  },
  {
    id: 'E16',
    number: 16,
    title: '巨人ゴルファーの300ヤードショット',
    subtitle: '車の下にティーがせり出し巨大ゴルフクラブで強打',
    description: '車体の真下から白いゴルフティーがニョキッと出現！静寂の中、超巨大な1番ウッドが振り下ろされ「カキィィン！！」と爽快な音で谷の彼方へナイスショット。',
    hint: '53.5m〜57.0m付近で停止する',
    category: 'zone_c_surreal',
    pacing: 'relief_betrayal',
    minMeters: 53.5,
    maxMeters: 57.0,
    pauseDurationSec: 1.1,
    iconType: 'golf',
  },
  {
    id: 'E17',
    number: 17,
    title: '過敏すぎる異常膨張エアバッグ',
    subtitle: 'エアバッグが風船のように巨大化して崖へ漂流',
    description: '小石がバンパーにコツンと当たった瞬間、車内から超巨大エアバッグがモコモコ異常膨張！気球のようにフワフワ浮き上がり、崖の上で破裂して急降下した。',
    hint: '57.0m〜60.5m付近で停止する',
    category: 'zone_c_surreal',
    pacing: 'chain_reaction',
    minMeters: 57.0,
    maxMeters: 60.5,
    pauseDurationSec: 1.0,
    iconType: 'airbag',
  },
  {
    id: 'E18',
    number: 18,
    title: '伝統芸能・路面下の超巨大バネ',
    subtitle: '道路の下から飛び出した巨大バネで大ジャンプ転落',
    description: '停止した足元に四角いハッチの継ぎ目が浮き出た次の瞬間、「ビヨヨヨ〜ン！！」と真っ赤な超巨大コイルバネが炸裂！問答無用で崖の向こうへ射出された。',
    hint: '60.5m〜64.0m付近で停止する',
    category: 'zone_c_surreal',
    pacing: 'instant_shock',
    minMeters: 60.5,
    maxMeters: 64.0,
    pauseDurationSec: 0.85,
    iconType: 'spring',
  },
  {
    id: 'E19',
    number: 19,
    title: '道路が実は巨大ワニの背中',
    subtitle: '眠っていた巨大ワニが目覚めて車を振り落とす',
    description: 'ゴツゴツした舗装路だと思っていた地面に黄色い爬虫類の目がパチッと開き、緑のウロコが隆起！大あくびをした巨大ワニの鼻先から谷底へ振り落とされた。',
    hint: '64.0m〜67.5m付近で停止する',
    category: 'zone_c_surreal',
    pacing: 'creeping_dread',
    minMeters: 64.0,
    maxMeters: 67.5,
    pauseDurationSec: 1.1,
    iconType: 'croc',
  },
  {
    id: 'E20',
    number: 20,
    title: '無駄に精巧なピタゴラ巨石ドミノ',
    subtitle: '標識から始まったドミノ倒しの最終段が車に直撃',
    description: '道路脇の標識がコテンと倒れ、ドラム缶→大タイヤ→5枚の巨大石板ドミノへと華麗に連鎖！最後の超重量モノリスが車のリアを直撃し崖下へ押し出した。',
    hint: '67.5m〜71.0m付近で停止する',
    category: 'zone_c_surreal',
    pacing: 'chain_reaction',
    minMeters: 67.5,
    maxMeters: 71.0,
    pauseDurationSec: 0.9,
    iconType: 'domino',
  },
  {
    id: 'E21',
    number: 21,
    title: '熱血カーリング・もぐもぐスイープ',
    subtitle: '路面が氷結し謎のスイーパー軍団に崖まで磨かれる',
    description: '路面が一瞬でツルツルの氷リンクに凍結！どこからともなく現れたブラシ持ちの選手2人が「ヤァーッ！ヤァーッ！」と前方を猛烈に擦り、車は綺麗に崖の外へ滑走した。',
    hint: '71.0m〜76.8m付近で停止する（77.7m付近を除く）',
    category: 'zone_c_surreal',
    pacing: 'chain_reaction',
    minMeters: 71.0,
    maxMeters: 76.8,
    pauseDurationSec: 0.95,
    iconType: 'curling',
  },

  // ================= ZONE D: 75〜95m 【ぬか喜び・安心直後の悲劇ゾーン】 =================
  {
    id: 'E22',
    number: 22,
    title: 'フライング歓喜の車ごと胴上げ',
    subtitle: 'クリアと勘違いした観客団に胴上げされ崖へ投下',
    description: '「ナイス寸止め！！」と紙吹雪を撒きながら熱狂した観客たちが乱入！「ワッショイ！ワッショイ！」と車ごと胴上げしながら前進し、勢い余って崖へ投げ落とされた。',
    hint: '78.2m〜82.0m付近で停止する',
    category: 'zone_d_irony',
    pacing: 'relief_betrayal',
    minMeters: 78.2,
    maxMeters: 82.0,
    pauseDurationSec: 1.25,
    iconType: 'crowd',
  },
  {
    id: 'E23',
    number: 23,
    title: '無情すぎる渓谷の追い風',
    subtitle: '停止した後に吹いた一陣の追い風でジワジワ転落',
    description: '完璧に止まった…はずだった。静寂のなか背後からヒューッと乾いた風が吹き、車が1cm、また5cmとゆっくり前進し始め、そのまま加速して崖から消えた。',
    hint: '82.0m〜85.5m付近で停止する',
    category: 'zone_d_irony',
    pacing: 'creeping_dread',
    minMeters: 82.0,
    maxMeters: 85.5,
    pauseDurationSec: 1.4,
    iconType: 'wind',
  },
  {
    id: 'E24',
    number: 24,
    title: 'バナナの皮・大惨事ピタゴラ',
    subtitle: 'バナナの皮で滑った配達バイクが消火栓を割り水圧転落',
    description: 'ホッと一息ついた横で、1枚のバナナの皮を踏んだピザ配達スクーターがスピンして消火栓に激突！噴き出した超高圧水流が車を直撃し崖へ押し流した。',
    hint: '85.5m〜88.5m付近で停止する',
    category: 'zone_d_irony',
    pacing: 'chain_reaction',
    minMeters: 85.5,
    maxMeters: 88.5,
    pauseDurationSec: 1.2,
    iconType: 'banana',
  },
  {
    id: 'E25',
    number: 25,
    title: '記念写真の「ちょっと寄りかかりすぎ」',
    subtitle: '観光客がトランクに寄りかかって記念撮影し押し出す',
    description: '見事な記録に感心した観光客が駆け寄り、「記念に1枚！」とリアトランクに背中を預けてピース！そのわずかな体重移動で車がゴロッと動き崖へ転がり落ちた。',
    hint: '88.5m〜91.5m付近で停止する',
    category: 'zone_d_irony',
    pacing: 'relief_betrayal',
    minMeters: 88.5,
    maxMeters: 91.5,
    pauseDurationSec: 1.35,
    iconType: 'camera',
  },
  {
    id: 'E26',
    number: 26,
    title: 'ワンテンポ遅れて崩れる断崖',
    subtitle: '完全停止して安心した直後、足元の崖ごと崩落',
    description: '残り数メートル！完璧なブレーキングに勝利を確信した1.5秒後……後輪の後ろに「ピキッ…」と亀裂が走り、道路の先端ごと谷底へ真っ逆さまに崩れ落ちた。',
    hint: '91.5m〜95.0m付近で停止する',
    category: 'zone_d_irony',
    pacing: 'relief_betrayal',
    minMeters: 91.5,
    maxMeters: 95.0,
    pauseDurationSec: 1.6,
    iconType: 'crumble',
  },

  // ================= ZONE E: 95〜100m 【寸止め極限・些細すぎる原因ゾーン】 =================
  {
    id: 'E27',
    number: 27,
    title: '安堵のシートリクライニング',
    subtitle: '運転手がホッとして背もたれを倒した反動で転落',
    description: '崖まで残りわずか数メートル！極限の緊張から解放されたドライバーが「ふぅ〜…」とシートを倒した瞬間、ガクンと揺れた反動で前輪が崖を踏み越えた。',
    hint: '95.0m〜98.5m付近（崖の手前ギリギリ）で停止する',
    category: 'zone_e_micro',
    pacing: 'whisper_micro',
    minMeters: 95.0,
    maxMeters: 98.5,
    pauseDurationSec: 1.8,
    iconType: 'seat',
  },
  {
    id: 'E28',
    number: 28,
    title: '運命の青い蝶々（0.1グラムの悲劇）',
    subtitle: '崖っぷちのボンネットに小さな蝶が止まりバランス崩壊',
    description: '神業の寸止め！バンパー半分が宙に浮いた奇跡の均衡……静寂のなか、小さな青い蝶々がヒラヒラと舞い降りてボンネット先端にちょこんと止まり、すべてが終わった。',
    hint: '98.5m〜99.99m（残り1.5m以内の超極限寸止め）で停止する',
    category: 'zone_e_micro',
    pacing: 'whisper_micro',
    minMeters: 98.5,
    maxMeters: 100.0,
    pauseDurationSec: 2.1,
    iconType: 'butterfly',
  },

  // ================= SPECIAL / BEHAVIORAL & OUTCOME ENDINGS (E29〜E36) =================
  {
    id: 'E29',
    number: 29,
    title: 'パニック・バックギア大射出',
    subtitle: '停止後にバックで逃げようとしてスタート台のバネで射出',
    description: '「やっぱり怖い！」と停止後にブレーキを長押しし続けてバックギアに突入！猛スピードでスタート地点へ逃げ帰ったものの、後方バリケードの巨大バネで結局崖まで飛ばされた。',
    hint: '完全停止したあと、さらにブレーキを長押しし続ける',
    category: 'secret_action',
    pacing: 'chain_reaction',
    pauseDurationSec: 0.4,
    iconType: 'reverse',
  },
  {
    id: 'E30',
    number: 30,
    title: '騒音厳禁！お怒り大落石',
    subtitle: 'クラクションの反響で岩山の怒れる大岩が落下',
    description: '走行中にクラクションを鳴らしすぎた結果、渓谷に響き渡った騒音で岩山のヌシ（眉毛つき大岩）が激怒！頭上からドスンと落ちてきて谷底へ叩き出された。',
    hint: '走行中にクラクションを3回以上鳴らしてから停止する',
    category: 'secret_action',
    pacing: 'instant_shock',
    pauseDurationSec: 0.9,
    iconType: 'horn',
  },
  {
    id: 'E31',
    number: 31,
    title: 'ポンピングブレーキ大共振ホッピング',
    subtitle: '小刻みなブレーキ連打でサスペンションが共振し跳躍転落',
    description: 'ブレーキを何度も小刻みに連打したせいでサスペンションが謎の固有振動数に突入！停止後もボヨンボヨンと跳ね続け、カエルのように崖を飛び越えてしまった。',
    hint: '1回の走行中にブレーキを7回以上小刻みにポンピングして停止する',
    category: 'secret_action',
    pacing: 'chain_reaction',
    pauseDurationSec: 0.85,
    iconType: 'bounce',
  },
  {
    id: 'E32',
    number: 32,
    title: '摩擦熱限界・タイヤ発火ロケット',
    subtitle: '超高速からのフルロック急制動でタイヤが発火しロケット暴走',
    description: '最高速付近からブレーキをベタ踏みし続け、タイヤが真っ赤にオーバーヒート！せっかく止まったのにリアタイヤがロケット噴射を起こし、音速で崖を突破した。',
    hint: '高速まで加速してからブレーキを一度も離さずタイヤ熱MAXで停止する',
    category: 'secret_action',
    pacing: 'relief_betrayal',
    pauseDurationSec: 1.0,
    iconType: 'fire',
  },
  {
    id: 'E33',
    number: 33,
    title: 'スタート拒否への鉄槌アーチ',
    subtitle: '一歩も走らず即停止し、呆れたスタートゲートに叩き飛ばされる',
    description: 'カウントダウン直後に1メートルも進まず即ブレーキ！「チキンにも程がある！」とスタートゲートの看板アーチ自体がバタッと倒れ込み、パターのように崖まで弾き飛ばされた。',
    hint: '0.0m〜0.8m以内（スタートライン直上）で即座に停止する',
    category: 'secret_action',
    pacing: 'relief_betrayal',
    minMeters: 0.0,
    maxMeters: 0.8,
    pauseDurationSec: 1.1,
    iconType: 'gate',
  },
  {
    id: 'E34',
    number: 34,
    title: '奇跡の77.7m大当たりコイン津波',
    subtitle: 'ラッキー77mゾーンでスロットが揃い金貨の濁流に流される',
    description: 'ラッキーセブン地点にピタリと停止！砂漠から巨大スロットマシンがせり出して「7・7・7」が揃うも、祝福の巨大金貨が何百枚も降り注ぎ、金貨ごと崖へ押し流された。',
    hint: '76.8m〜78.2m（ラッキー77.7m付近）で停止する',
    category: 'secret_action',
    pacing: 'chain_reaction',
    minMeters: 76.8,
    maxMeters: 78.2,
    pauseDurationSec: 0.9,
    iconType: 'slot',
  },
  {
    id: 'E35',
    number: 35,
    title: '普通にブレーキ間に合わず転落',
    subtitle: 'ブレーキを踏んだものの減速しきれず崖から滑落',
    description: 'ギリギリを攻めすぎてタイヤが悲鳴を上げたまま100mラインを通過！中途半端な速度で崖っぷちからズザーッと滑り落ち、谷底へ綺麗にダイブした。',
    hint: 'ブレーキを踏んだ状態で100mの崖を飛び出してしまう',
    category: 'cliff_outcome',
    pacing: 'instant_shock',
    pauseDurationSec: 0.0,
    iconType: 'skid',
  },
  {
    id: 'E36',
    number: 36,
    title: '【真の結末】ノーブレーキ・奇跡の生還',
    subtitle: 'アクセル全開のまま大空を翔け、谷底の秘密の足場へ大着地！',
    description: '一切の迷いを捨て、一度もブレーキを踏まず最高速度のまま100mの断崖絶壁から大ジャンプ！誰もが最悪の失敗と思ったその先にあった「秘密の着地台」へ見事タッチダウンし、真のチキンレース覇者となった！',
    hint: '？？？【まだ見ぬ真実の結末】',
    category: 'cliff_outcome',
    pacing: 'miracle_climax',
    pauseDurationSec: 0.0,
    isTrueClear: true,
    isSecretSpoiler: true,
    iconType: 'crown',
  },
];

export const EVENTS_BY_ID: Record<string, EventDefinition> = Object.fromEntries(
  EVENTS_CATALOG.map((ev) => [ev.id, ev])
);

/**
 * Selects which EventDefinition triggers when the car stops at `stopDistanceM` (< 100m).
 * Smart anti-frustration rule:
 * - Explicit opt-in actions (Reverse after stop `E29`, Horn >= 3 `E30`, Start < 0.8m `E33`, Slot 76.8..78.2m `E34`) always trigger reliably.
 * - Incidental driving style triggers (`E31` Pump >= 7, `E32` Max Tire Heat >= 0.92) trigger IMMEDIATELY if not yet discovered;
 *   once discovered, the player's targeted distance-band event takes priority unless the distance band is ALSO already discovered!
 */
export function resolveStoppedEvent(
  telemetry: RunTelemetry,
  discoveredIds: Set<string>
): EventDefinition {
  const d = Math.max(0, Math.min(99.999, telemetry.stopDistanceM));

  if (telemetry.triggeredReverseAfterStop) {
    return EVENTS_BY_ID['E29'];
  }
  if (d < 0.8) {
    return EVENTS_BY_ID['E33'];
  }
  if (telemetry.hornCount >= 3) {
    return EVENTS_BY_ID['E30'];
  }
  if (d >= 76.8 && d < 78.2) {
    return EVENTS_BY_ID['E34'];
  }

  // Find matching distance band event (E01..E28)
  const bandEvent =
    EVENTS_CATALOG.find(
      (ev) =>
        ev.id !== 'E33' &&
        ev.id !== 'E34' &&
        ev.minMeters !== undefined &&
        ev.maxMeters !== undefined &&
        d >= ev.minMeters &&
        d < ev.maxMeters
    ) ?? EVENTS_BY_ID['E28'];

  const bandAlreadyFound = discoveredIds.has(bandEvent.id);

  // Check Pump resonance (E31): if player pumped 7+ times, trigger E31 if E31 is undiscovered
  // (except in razor-edge 95..100m Zone E if that Zone E band is still undiscovered!)
  if (telemetry.brakePressCount >= 7) {
    if (!discoveredIds.has('E31') && (d < 95.0 || bandAlreadyFound)) {
      return EVENTS_BY_ID['E31'];
    }
    if (bandAlreadyFound && telemetry.brakePressCount >= 9) {
      return EVENTS_BY_ID['E31'];
    }
  }

  // Check Tire Fire Rocket (E32): require full high-speed continuous lockup (>= 148 km/h & tireHeat >= 0.98)
  // AND prioritize any UNDISCOVERED distance-band event first so stopping at a new meter zone plays that zone's event!
  if (
    telemetry.maxTireHeat >= 0.98 &&
    telemetry.brakePressCount === 1 &&
    telemetry.peakSpeedKmh >= 148
  ) {
    if (!discoveredIds.has('E32') && bandAlreadyFound) {
      return EVENTS_BY_ID['E32'];
    }
    if (!discoveredIds.has('E32') && d >= 55.0 && d < 90.0) {
      return EVENTS_BY_ID['E32'];
    }
  }

  return bandEvent;
}

export const SECRET_MESA_REQUIRED_FALLS = 7;

export interface SecretMesaProgress {
  zonesCleared: number;
  totalZones: number;
  fallEventsCount: number;
  requiredFallEvents: number;
  unlocked: boolean;
}

/**
 * Evaluates whether the "Secret Valley Landing Pad Construction" is complete:
 * Requires experiencing at least 1 fall in ALL 4 distance bands (0-25m, 25-50m, 50-75m, 75-100m)
 * AND discovering at least 7 distinct fall events total.
 */
export function getSecretMesaProgress(discoveredIds: Iterable<string>): SecretMesaProgress {
  const set = discoveredIds instanceof Set ? discoveredIds : new Set(discoveredIds);
  let z1 = false;
  let z2 = false;
  let z3 = false;
  let z4 = false;
  let fallEventsCount = 0;

  for (const id of set) {
    const ev = EVENTS_BY_ID[id];
    if (!ev) continue;
    if (!ev.isTrueClear) {
      fallEventsCount += 1;
    }
    if (ev.category === 'zone_a_mega' || ev.id === 'E33') z1 = true;
    else if (ev.category === 'zone_b_nature') z2 = true;
    else if (ev.category === 'zone_c_surreal') z3 = true;
    else if (ev.category === 'zone_d_irony' || ev.category === 'zone_e_micro' || ev.id === 'E34') {
      z4 = true;
    }
  }

  const zonesCleared = Number(z1) + Number(z2) + Number(z3) + Number(z4);
  const unlocked =
    set.has('E36') || (zonesCleared >= 4 && fallEventsCount >= SECRET_MESA_REQUIRED_FALLS);

  return {
    zonesCleared,
    totalZones: 4,
    fallEventsCount,
    requiredFallEvents: SECRET_MESA_REQUIRED_FALLS,
    unlocked,
  };
}

