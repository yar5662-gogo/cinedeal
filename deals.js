// 教學用虛構資料。這裡是資料層，不是實際影城或銀行優惠。
const cinemas = [
  { id: "star", name: "星幕影城・西屯館", district: "西屯區", original: 340 },
  { id: "light", name: "光盒影城・北區館", district: "北區", original: 330 },
  { id: "time", name: "拾光影城・南屯館", district: "南屯區", original: 320 },
  { id: "screen", name: "映日影城・東區館", district: "東區", original: 350 }
];
const cardNames = { none: "無需信用卡", a: "A 銀行｜經典卡", b: "B 銀行｜享樂卡", c: "C 銀行｜生活卡", d: "D 銀行｜回饋卡" };

// 每一筆優惠為一個 Object；以下固定為單張一般 2D 電影票。
const deals = [
  {id:1, cinema:"star", card:"a", day:"weekday", identity:"all", price:220, title:"經典卡平日優惠"},
  {id:2, cinema:"star", card:"b", day:"all", identity:"all", price:260, title:"享樂卡購票方案"},
  {id:3, cinema:"star", card:"none", day:"all", identity:"student", price:280, title:"學生優惠票"},
  {id:4, cinema:"star", card:"none", day:"weekday", identity:"all", price:300, title:"平日入場優惠"},
  {id:5, cinema:"star", card:"d", day:"weekend", identity:"all", price:290, title:"回饋卡假日優惠"},
  {id:6, cinema:"light", card:"c", day:"weekday", identity:"all", price:230, title:"生活卡平日優惠"},
  {id:7, cinema:"light", card:"a", day:"all", identity:"all", price:270, title:"經典卡購票方案"},
  {id:8, cinema:"light", card:"none", day:"all", identity:"student", price:270, title:"學生優惠票"},
  {id:9, cinema:"light", card:"b", day:"weekend", identity:"all", price:280, title:"享樂卡假日優惠"},
  {id:10, cinema:"light", card:"none", day:"weekday", identity:"all", price:290, title:"平日入場優惠"},
  {id:11, cinema:"time", card:"b", day:"weekday", identity:"all", price:210, title:"享樂卡平日優惠"},
  {id:12, cinema:"time", card:"d", day:"all", identity:"all", price:250, title:"回饋卡購票方案"},
  {id:13, cinema:"time", card:"none", day:"all", identity:"student", price:260, title:"學生優惠票"},
  {id:14, cinema:"time", card:"c", day:"weekend", identity:"all", price:270, title:"生活卡假日優惠"},
  {id:15, cinema:"time", card:"none", day:"weekday", identity:"all", price:280, title:"平日入場優惠"},
  {id:16, cinema:"screen", card:"a", day:"weekday", identity:"all", price:240, title:"經典卡平日優惠"},
  {id:17, cinema:"screen", card:"c", day:"all", identity:"all", price:275, title:"生活卡購票方案"},
  {id:18, cinema:"screen", card:"none", day:"all", identity:"student", price:290, title:"學生優惠票"},
  {id:19, cinema:"screen", card:"d", day:"weekend", identity:"all", price:300, title:"回饋卡假日優惠"},
  {id:20, cinema:"screen", card:"none", day:"weekday", identity:"all", price:310, title:"平日入場優惠"}
].map(function(deal) {
  const cinema = cinemas.find(function(item) { return item.id === deal.cinema; });
  return { ...deal, district: cinema.district, cinemaName: cinema.name, original: cinema.original,
    savings: cinema.original - deal.price };
});

if (typeof module !== "undefined") module.exports = { cinemas, cardNames, deals };
