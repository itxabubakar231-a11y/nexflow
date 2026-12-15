export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className="nf-brand">
      <svg viewBox="0 0 42 32" aria-hidden="true" fill="none">
        <path
          d="M2 24 8 7c1.8-5.6 9.4-5.1 11.9-.2L27 20 32 5c1.9-6 12-5.2 9.3 2.4L35.6 24c-2.2 6.3-9.2 7.5-13 1.1L15 12 10.5 27C8.2 33.5-.8 31 2 24Z"
          fill="#35ba65"
        />
        <path
          d="M7.6 8.2c2.6-8.6 9-6.4 12.3-1.4l8.8 14.7c1.6 2.4 4.8 3.7 7.7.1-2 10.4-11 10.4-15 4.1l-8.5-14c-1.4-2.1-3-3.2-5.3-3.5Z"
          fill="#55d775"
        />
        <path
          d="m7 10 4.7 4.6-1.1 12.1L15 15.4C13.6 11.8 10.5 9.5 7 10ZM27 18l4.3-11.2-2.1 10.7c1.4 3 3.4 4.6 6 4.3-3 1.8-6.1 0-8.2-3.8Z"
          fill="#087348"
          opacity=".65"
        />
      </svg>
      {!small && 'NexFlow'}
    </span>
  );
}
