import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/advertise")({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/sponsor",
      search: true,
      hash: location.hash,
      replace: true,
      statusCode: 301,
    });
  },
});
