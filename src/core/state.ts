const $ = <K extends string>(id: K) =>
    document.getElementById(id) as K extends keyof Controls
      ? Controls[K]
      : HTMLElement,
  esc = (x) =>
    String(x).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const initial: Dashboard = {
  title: "Sourcing overview",
  widgets: [
    {
      type: "kpi",
      title: "Total spend",
      value: "$2.48M",
      note: "+12.4% vs May",
      width: 4,
      values: [4, 5, 4, 8, 6, 7, 10, 8, 13, 12, 16],
    },
    {
      type: "kpi",
      title: "Purchase orders",
      value: "1,284",
      note: "+8.2% vs May",
      width: 4,
      values: [4, 7, 7, 6, 10, 12, 9, 13, 11, 12, 15],
    },
    {
      type: "kpi",
      title: "On-time delivery",
      value: "94.6%",
      note: "−1.2 pp vs May",
      width: 4,
      values: [14, 16, 10, 13, 11, 15, 12, 13, 7, 10, 8],
    },
    {
      type: "line",
      title: "Monthly spend ($M)",
      width: 7,
      labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
      values: [1.24, 1.86, 1.53, 2.31, 2.206, 2.48],
    },
    {
      type: "donut",
      title: "Spend by category",
      width: 5,
      labels: ["Apparel", "Home", "Electronics", "Other"],
      values: [42, 29, 18, 11],
    },
    {
      type: "table",
      title: "Supplier watchlist",
      width: 12,
      labels: [
        "Supplier",
        "Country",
        "Open orders",
        "Overdue",
        "On-time delivery",
      ],
      rows: [
        ["Sierra Textiles", "Mexico", 84, 9, "89.3%"],
        ["Pacific Works", "Vietnam", 76, 5, "93.4%"],
        ["Atlas Home", "India", 65, 2, "96.9%"],
      ],
    },
  ],
};
let state = initial,
  historyStack: Dashboard[] = [],
  model = "",
  controller: AbortController | null,
  revision = 0;
