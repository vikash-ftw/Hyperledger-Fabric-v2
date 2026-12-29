#!/bin/bash
# Sweeps BatchSize x BatchTimeout, 3 interleaved rounds, 1000 unique inserts @ 100 in flight via the REST API.
# Needs a running network, a deployed chaincode and the node-sdk-app running on :8000 (npm start).
# Appends one JSON line per run to results-<stateDb>.jsonl and skips runs already recorded there, so it can be resumed.
set -u
BENCH=$(cd "$(dirname "$0")" && pwd)
NET=${NET:-$(cd "$BENCH/../../../Fabric_NetworkApp" && pwd)}
# the state DB the ledger was created with, not whatever .env says now
STATE_DB=$(cat "$NET/system-genesis-block/.statedb") || exit 1
RESULTS=$BENCH/results-$STATE_DB.jsonl
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
SIZES=(10 50 100 500)
TIMEOUTS=(250ms 1s 2s)
ROUNDS=3
TOTAL=1000
CONC=100
CHANNEL=mychannel
RUN_ID=$(date +%s)

cd "$NET"
export PATH=$NET/../bin:$PATH FABRIC_CFG_PATH=$NET/../config/ CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID=Org1MSP CORE_PEER_ADDRESS=localhost:7051
export CORE_PEER_MSPCONFIGPATH=$NET/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp
export CORE_PEER_TLS_ROOTCERT_FILE=$NET/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt
ORDERER_CA=$NET/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem

height() { peer channel getinfo -c $CHANNEL 2>/dev/null | sed 's/Blockchain info: //' | jq .height; }

live_config() {
  peer channel fetch config $WORK/cfg.pb -o localhost:7050 -c $CHANNEL --tls --cafile $ORDERER_CA >/dev/null 2>&1
  configtxlator proto_decode --input $WORK/cfg.pb --type common.Block \
    | jq -r '.data.data[0].payload.data.config.channel_group.groups.Orderer.values | "\(.BatchSize.value.max_message_count) \(.BatchTimeout.value.timeout)"'
}

read cur_size cur_timeout < <(live_config)
echo "state db: $STATE_DB"
echo "start config: size=$cur_size timeout=$cur_timeout"
orig_size=$cur_size
orig_timeout=$cur_timeout

for round in $(seq 1 $ROUNDS); do
  for size in "${SIZES[@]}"; do
    for timeout in "${TIMEOUTS[@]}"; do
      if [ -f $RESULTS ] && jq -e --argjson r $round --argjson s $size --arg t $timeout \
          'select(.round==$r and .batchSize==$s and .batchTimeout==$t)' $RESULTS >/dev/null 2>&1; then
        echo "skip round=$round size=$size timeout=$timeout (already recorded)"; continue
      fi
      # configtxlator refuses an update with no changes, so only touch what differs
      if [ "$cur_size" != "$size" ]; then
        ./scripts/updateBatchSize.sh $CHANNEL $size >> $WORK/config_updates.log 2>&1 || { echo "batch size update failed"; exit 1; }
      fi
      if [ "$cur_timeout" != "$timeout" ]; then
        ./scripts/updateBatchTimeout.sh $CHANNEL $timeout >> $WORK/config_updates.log 2>&1 || { echo "batch timeout update failed"; exit 1; }
      fi
      # the update returns before its config block commits, so poll until the channel reports the new values
      for _ in $(seq 1 15); do
        read cur_size cur_timeout < <(live_config)
        [ "$cur_size" = "$size" ] && [ "$cur_timeout" = "$timeout" ] && break
        sleep 2
      done
      if [ "$cur_size" != "$size" ] || [ "$cur_timeout" != "$timeout" ]; then
        echo "config verify mismatch: wanted $size/$timeout got $cur_size/$cur_timeout"; exit 1
      fi

      tag="r${round}-s${size}-t${timeout}-${RUN_ID}"
      node $BENCH/loadgen.mjs 50 50 "warm-$tag" $WORK/warm.json >/dev/null
      sleep 3
      h0=$(height)
      node $BENCH/loadgen.mjs $TOTAL $CONC "B-$tag" $WORK/last.json > $WORK/last.txt
      # let any final timeout-cut block land before reading the height
      sleep 3
      h1=$(height)
      jq -c --arg r "$round" --arg s "$size" --arg t "$timeout" --argjson b "$((h1 - h0))" \
        '. + {round:($r|tonumber), batchSize:($s|tonumber), batchTimeout:$t, blocks:$b, txPerBlock:(if $b>0 then (.success/$b*100|round/100) else null end)}' \
        $WORK/last.json >> $RESULTS
      echo "round=$round size=$size timeout=$timeout blocks=$((h1 - h0)) $(cat $WORK/last.txt)"
    done
  done
done

# leave the channel as it was found
[ "$cur_size" != "$orig_size" ] && ./scripts/updateBatchSize.sh $CHANNEL $orig_size >/dev/null 2>&1
[ "$cur_timeout" != "$orig_timeout" ] && ./scripts/updateBatchTimeout.sh $CHANNEL $orig_timeout >/dev/null 2>&1
echo "BENCHMARK COMPLETE (channel restored to $orig_size / $orig_timeout)"
