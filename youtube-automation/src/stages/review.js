// Human gate. The orchestrator pauses here until `approve <runId> review` is run.
module.exports = async function review(ctx) {
  if (ctx.state.approvals.review) return {};
  return { awaitingApproval: true };
};
