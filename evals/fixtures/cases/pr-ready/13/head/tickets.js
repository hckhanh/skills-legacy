const tickets = [
  { seat: "A12", show: "Matinee" },
  { seat: "B14", show: "Evening" },
  { seat: "B15", show: "Evening" },
];
function retrySeat(seat) {
  const { show } = tickets.find(ticket => ticket.seat === seat);
  return tickets.find(ticket => ticket.show === show).seat;
}
