function renderIdeas() {
  const widgets = state.widgets;
  const isChart = (w) => simpleChart(w) || w.type === "grouped";
  const chart =
    widgets.find((w) => isChart(w) && w.title.startsWith("Spend by country")) ||
    widgets.find(isChart) ||
    widgets.find((w) => w.type === "kpi");
  const id = chart ? widgets.indexOf(chart) + 1 : 1;
  const title = chart?.title || widgets[0].title;
  const newTitle = /country/i.test(title)
    ? "Regional spend"
    : /workout/i.test(title)
      ? "Activity overview"
      : /spend/i.test(title)
        ? "Spending overview"
        : "Highlights";
  const palette = chart?.style?.palette === "ocean" ? "sunset" : "ocean";
  const ideas = [
    chart
      ? `Use the ${palette} palette and rename widget ${id} to ${newTitle}`
      : "Rename widget 1 to Highlights and make its title large",
    `Make widget ${id} full width and give it a dark background`,
    `Use a serif font and a large title on widget ${id}`,
  ];
  const count = widgets.findIndex(
    (w) => simpleChart(w) && sourceOf(w) === "workouts/category",
  );
  if (count >= 0 && !widgets[count].options?.unit)
    ideas.push("Show units on each value of widget " + (count + 1));
  const custom = widgets.findIndex(
    (w) =>
      simpleChart(w) &&
      !w.composition &&
      w.values.every((n) => n >= 0) &&
      w.values.some(Boolean),
  );
  const composed = widgets.findIndex((w) => w.composition || w.component);
  if (composed >= 0)
    ideas.push("Restore the standard chart on widget " + (composed + 1));
  else if (custom >= 0)
    ideas.push(
      "Show widget " +
        (custom + 1) +
        " as a total above tiles with labels, values and shares",
    );
  if (chart)
    ideas.push(
      `Change the colors of ${title.length <= 36 && !title.includes("<|") ? title : "widget " + id}`,
    );
  const styled = widgets.findIndex((w) => w.style?.background);
  if (
    styled >= 0 &&
    widgets.some(
      (w) => w.style?.background !== widgets[styled].style.background,
    )
  )
    ideas.push(`Give all widgets the same background as widget ${styled + 1}`);
  if (
    widgets.length < widgetLimit &&
    !widgets.some((w) => w.title.startsWith("Spend by country"))
  )
    ideas.push("Break down spend by country");
  if (widgets.some((w) => w.type === "line"))
    ideas.push("Turn the trend into bars");
  if (widgets.length < widgetLimit)
    ideas.push(
      "Rank suppliers by overdue rate",
      "Create a heatmap of workouts by day and category",
    );
  ideas.push("Build a supplier risk dashboard");
  ideas.push(
    state.title === "Fitness overview"
      ? "Build a new sourcing dashboard"
      : "Build a new fitness dashboard",
  );
  const container = $("ideas");
  container.replaceChildren(
    container.querySelector("small"),
    ...ideas.map((text) => {
      const button = document.createElement("button");
      button.textContent = text;
      return button;
    }),
  );
}
// Only model edits pass a command. Keep manual edits, Undo and initial load instant.
