const tickets = [
  { seat: "A12", show: "Matinee" },
  { seat: "B14", show: "Evening" },
  { seat: "B15", show: "Evening" },
];
function retrySeat(seat) {
  return tickets.find(ticket => ticket.seat === seat).seat;
}
