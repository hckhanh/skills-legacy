let visit = { id: "V28", status: "Scheduled", room: "Cedar wing · Room 6", shortcut: true };

function refresh() {
  visit = { ...visit, status: "Arrived" };
}
