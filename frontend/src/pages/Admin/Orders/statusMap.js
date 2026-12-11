export const STATUS_MAP = {
  placed: { label: 'Placed', badgeClass: 'ap-badge--yellow' },
  pending: { label: 'Pending', badgeClass: 'ap-badge--yellow' },
  confirmed: { label: 'Confirmed', badgeClass: 'ap-badge--blue' },
  packed: { label: 'Packed', badgeClass: 'ap-badge--purple' },
  ready_for_pickup: { label: 'Ready for pickup', badgeClass: 'ap-badge--purple' },
  out_for_delivery: { label: 'Out for delivery', badgeClass: 'ap-badge--purple' },
  completed: { label: 'Completed', badgeClass: 'ap-badge--green' },
  cancelled: { label: 'Cancelled', badgeClass: 'ap-badge--red' },
  returned: { label: 'Returned', badgeClass: 'ap-badge--orange' },
  processing: { label: 'Confirmed', badgeClass: 'ap-badge--blue' },
  shipped: { label: 'Out for delivery', badgeClass: 'ap-badge--purple' },
  delivered: { label: 'Completed', badgeClass: 'ap-badge--green' },
};
