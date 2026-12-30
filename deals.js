// CD-FINAL-001｜以分店官網一般 2D 全票計算差額，不含加價或手續費。
const cinemas = [
  { id: "top", name: "台中大遠百威秀影城", district: "西屯區", original: 350,
    source: "https://www.vscinemas.com.tw/theater/detail2.aspx?id=11" },
  { id: "tiger", name: "MUVIE CINEMAS 台中 TIGER CITY", district: "西屯區", original: 360,
    source: "https://www.vscinemas.com.tw/theater/detail2.aspx?id=12" },
  { id: "ifg", name: "台中 iFG 遠雄廣場威秀影城", district: "東區", original: 340,
    source: "https://www.vscinemas.com.tw/theater/detail.aspx?id=26" },
  { id: "ucc", name: "全球影城", district: "西區", original: 200,
    source: "https://www.ucc-cinema.com.tw/about-us.html" }
];

const cardNames = { none: "無需信用卡" };
const typeNames = { member: "儲值會員", morning: "早場", student: "學生", receipt: "發票", credit: "信用卡" };
const offers = {
  member: { title: "iShow 儲值會員票", condition: "限 iShow 會員以儲值金全額付款，僅註冊會員不適用。" },
  morning: { title: "早場優惠票", condition: "限影城標示為早場的場次，請先核對放映時間。" },
  student: { title: "學生優待票", condition: "限學生本人，購票、取票及入場時請備妥有效學生證。" },
  receipt: { title: "全聯發票平日優惠", condition: "限週一至週五平日，須出示當期全聯紙本發票。" }
};

// 信用卡方案須確認有效期間與適用日後再加入。
const deals = [
  ["top", "member", 270], ["top", "morning", 310], ["top", "student", 330],
  ["tiger", "member", 280], ["tiger", "morning", 320], ["tiger", "student", 340],
  ["ifg", "member", 260], ["ifg", "morning", 300], ["ifg", "student", 310],
  ["ucc", "student", 150], ["ucc", "receipt", 150]
].map(([cinema, type, price], index) => {
  const { name, original, district, source } = cinemas.find(item => item.id === cinema);
  return {
    id: index + 1, cinema, cinemaName: name, district, original, source,
    type, ...offers[type], price, savings: original - price, card: "none",
    day: type === "receipt" ? "weekday" : "all",
    identity: type === "student" ? "student" : "all",
    checked: "2026-12-30", validity: "常態票價，依影城最新公告為準"
  };
});

if (typeof module !== "undefined") module.exports = { cinemas, cardNames, typeNames, deals };
