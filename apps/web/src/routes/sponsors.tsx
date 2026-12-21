import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/sponsors")({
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
