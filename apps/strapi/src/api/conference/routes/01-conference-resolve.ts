// Loads before the core router so `/conferences/resolve` is not read as `/conferences/:id`.
export default {
  routes: [
    {
      method: "GET",
      path: "/conferences/resolve",
      handler: "conference.resolve",
    },
  ],
};
