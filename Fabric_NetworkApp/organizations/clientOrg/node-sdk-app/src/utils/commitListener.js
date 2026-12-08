// Color codes for console logging
const RED = "\x1b[31m\n";
const GREEN = "\x1b[32m\n";
const RESET = "\x1b[0m";

// One closure per transaction: removeCommitListener matches by function identity, so a shared listener breaks under concurrency
const createCommitListener = (txId) => (err, event) => {
  if (err) {
    console.log(`${RED}-- Commit event error for txnId ${txId}: ${err} --${RESET}`);
    return;
  }
  console.log(
    `${GREEN}**-- Endorser Peer -> Name: ${event.peer.name} --**${RESET}`
  );
  const txnEvent = event.getContractEvents()[0]?.getTransactionEvent();
  if (!txnEvent) {
    console.log(`***-- txnId: ${txId} committed (no contract event) --***`);
    return;
  }
  console.log(
    `***-- txnId: ${txnEvent.transactionId} txnStatus: ${txnEvent.status} --***`
  );
  console.log(`***-- Is txn Committed: ${txnEvent.isValid} --***`);
  console.log(
    `${GREEN}***-- Block Number: ${txnEvent.getBlockEvent().blockNumber.toString()} --***${RESET}`
  );
};

export { createCommitListener };
