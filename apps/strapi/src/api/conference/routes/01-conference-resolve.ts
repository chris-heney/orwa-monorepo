// Loads before the core router so `/conferences/resolve` and `/conferences/fork` are not read as `/conferences/:id`.
export default {
  routes: [
    {
      method: "GET",
      path: "/conferences/resolve",
      handler: "conference.resolve",
    },
    {
      method: "POST",
      path: "/conferences/fork",
      handler: "conference.fork",
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};
