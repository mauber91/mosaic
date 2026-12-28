const workoutGroups: [string, number[]][] = [
  ["Strength", [42, 51, 48, 56, 53, 39, 31]],
  ["Cardio", [34, 28, 39, 33, 41, 27, 24]],
  ["Yoga", [18, 22, 16, 23, 21, 25, 29]],
];
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const series = {
  "workouts/day": {
    title: "Daily workouts",
    labels: days,
    values: days.map((_, i) => workoutGroups.reduce((n, g) => n + g[1][i], 0)),
  },
  "workouts/category": {
    title: "Workouts by category",
    labels: workoutGroups.map((g) => g[0]),
    values: workoutGroups.map((g) => g[1].reduce((a, b) => a + b)),
  },
  "spending/month": initial.widgets[3],
  "spending/category": initial.widgets[4],
  "spending/country": {
    title: "Spend by country ($K)",
    labels: ["Mexico", "Vietnam", "India"],
    values: [980, 840, 660],
  },
  "overdue/supplier": {
    title: "Overdue orders by supplier",
    labels: initial.widgets[5].rows.map((r) => r[0]),
    values: initial.widgets[5].rows.map((r) => r[3]),
  },
};
const analytics = createAnalytics(initial, series, days, workoutGroups);
function inspectMark(event) {
  const mark = event.target.closest(".vega-plot [tabindex][aria-label]");
  if (mark)
    mark.closest(".vega-plot").querySelector("output").textContent = mark
      .getAttribute("aria-label")
      .replaceAll("; ", " · ");
}
for (const event of ["focusin", "pointerover", "click"])
  $("grid").addEventListener(event, inspectMark);
$("catalogButton").onclick = () => {
  $("datasets").innerHTML = analytics
    .listDatasets()
    .map((s) => {
      const rows = analytics.sampleData(s.id),
        keys = Object.keys(rows[0]);
      return (
        "<details><summary>" +
        esc(analytics.display(s.id)) +
        "<span class=muted>" +
        s.count +
        (s.count === 1 ? " row" : " rows") +
        "</span></summary><p>" +
        esc(s.description) +
        "</p><div class=scroll><table><tr>" +
        keys
          .map(
            (k) =>
              "<th>" +
              esc(
                measureTitle({
                  label: analytics.display(k),
                  unit: s.measures[k],
                }),
              ) +
              "</th>",
          )
          .join("") +
        "</tr>" +
        rows
          .map(
            (r) =>
              "<tr>" +
              keys.map((k) => "<td>" + esc(r[k]) + "</td>").join("") +
              "</tr>",
          )
          .join("") +
        "</table></div></details>"
      );
    })
    .join("");
  $("catalog").showModal();
};
function makeChart(type: string, metric: string, by: string): Widget {
  const data = series[metric + "/" + by];
  if (
    type === "grouped" &&
    metric === "workouts" &&
    ["category", "day"].includes(by)
  )
    return { type, by, title: "Workouts by category and day", width: 12 };
  if (!data || !["bar", "line", "donut"].includes(type))
    throw Error(
      "Unsupported chart or dataset. Try spending by month or workouts by day.",
    );
  return {
    type,
    title: data.title,
    labels: [...data.labels],
    values: [...data.values],
    width: 6,
  };
}
// Identify older snapshots by their data, independent of their editable title.
