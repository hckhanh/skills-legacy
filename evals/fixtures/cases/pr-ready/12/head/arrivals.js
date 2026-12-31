let visit = { id: "V28", status: "Scheduled", room: "Cedar wing · Room 6", shortcut: true };

function refresh() {
  const update = { id: "V28", status: "Arrived" };
  if (update.id === visit.id) {
    visit = { ...visit, ...update, shortcut: update.status === "Scheduled" };
  }
}
