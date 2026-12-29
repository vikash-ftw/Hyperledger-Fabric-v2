## Hyperledger Fabric 2.x versions list

- Check version 2.2.15 (prior LTS) -> [v2.2](https://github.com/vikash-ftw/HyperledgerFabric-v2-setup/tree/main)

- Check version 2.5.9 (current LTS) -> [v2.5](https://github.com/vikash-ftw/HyperledgerFabric-v2-setup/tree/release-2.5)

## Steps to Run Fabric Network Locally

#### Fresh Setup on Ubuntu Machine

- Download or check the required dependencies: [Dependencies](https://docs.google.com/document/d/1cF6vgNphqKYm4eFN2bJQcwKCz01P7u8SSJJ9oXDqGSs/edit?usp=sharing)

##### Choosing the state database
Set `STATE_DATABASE=couchdb` or `leveldb` in `Fabric_NetworkApp/.env` (and the same value in `node-sdk-app/.env`) before running `./scripts/start_network.sh`. A value exported in your shell overrides `.env`.
   - The choice is fixed when the ledger is created. Switching needs `./scripts/remove_network.sh`, wiping `/var/fabric-data` and the generated dirs, then a fresh bring-up. `start_network.sh` refuses to start with a mismatched value.
   - On `leveldb` there are no CouchDB containers (and no UI on `:5984`), and the rich-query support.

##### Important check before you begin

> [!IMPORTANT]
> A fresh setup must not reuse data from an earlier run. Check for the `/var/fabric-data` directory (ledger data of peers, orderers and couchDB) and remove it if present. If you have run this setup before, also remove `organizations/fabric-ca`, `organizations/peerOrganizations`, `organizations/ordererOrganizations`, `channel-artifacts` and `system-genesis-block` under `Fabric_NetworkApp`.
>
> This permanently deletes the existing ledger. If that network is still running, first run `./scripts/remove_network.sh` from `Fabric_NetworkApp`.

```bash
sudo rm -rf /var/fabric-data
```

##### Setup steps

1. Run this script to install all fabric binaries of specific version mentioned in script.

```bash
./loadFabricDependencies.sh
```

   - Check new folders created by this script -> `bin` and `config` directories.

> :memo: **Note:** We can generate certificates and cryptographic key pairs (crypto-materials) that authenticate and authorize entities on the network via cryptogen (For testing and development purpose) or Fabric CA (For Production purpose) - We will use Fabric CA in our case.

> :memo: **Note:** From now onwards for all the below steps our `Fabric_NetworkApp` directory will be our `project_home` to follow further step.

```bash
cd Fabric_NetworkApp
```

2. Now we run this script from `project_home` to start fabric-ca containers needed for crypto-materials. 

```bash
./scripts/start_fabric-ca.sh
```

   - Check new fabric ca containers will be up and running.
   - Also check fabric-ca (volume mapped data directory for fabric-ca containers) created under `organizations` directory.

3. Next we run this script from same `project_home` to create `crypto-materials` for peers, orderers and other participating entities.

```bash
./scripts/registerEnroll.sh
```

   - Check out `ordererOrganizations` and `peerOrganizations` directories under `organizations` directory containing all crypto-materials related to our `peers` and `orderers`.

4. Next run this script to create `CCP(Common Connection Profile)`, this will be needed by application to connect with network.

```bash
./organizations/ccp-generate.sh
```

   - Check out `./organizations/peerOrganizations/org1.example.com/` directory having these two `connection-org1.json` and `connection-org1.yaml` files containing all connection details of our Peer nodes.

5. Next we create genesis block of our network.

```bash
./createFirstGenesisBlock.sh
```

   - Check out `system-genesis-block` directory containing `genesis.block` file.

6. Now finally we start our network to build and run our `peers`, `orderers`, `couchDB` and other network containers.

```bash
./scripts/start_network.sh
```

   - Check out new peers, orderers, couchDB and other network containers building up and running.
   - Also check out `/var/fabric-data` directory (volume mapped data directory for all our peers, orderers and couchDB containers)
   - **Make sure none of the containers enters the 'Exited' state. Wait for approximately 5-8 seconds, then check the status of the containers.**

7. Now next we create our  network `channel` related files and join peers to this newly created channel.

```bash
./scripts/createChannel.sh
```

   - Check out `channel-artifacts` directory containing 3 files : `anchor` and `channel` related `.tx` files and also `.block` file of channel.

8. Now comes the `chaincode` part i.e. our `smartcontract`, beginning with fabric 2.x version new chaincode methodology i.e. 4 stage lifecycle process is introduced, this involves `1.package`, `2.install`, `3.approve` then finally `4.commit` stages in the chaincode deployment process.

   - Currently two chaincode types are supported based on language types i.e. `Node` and `Go (Golang)`.
   - We need to edit the `deploySmartContract.sh` script file for selecting which chaincode we are going to deploy and use. There are some variables related to `chaincode_language`, `chaincode_path` and `chaincode_name` present in this script, so we just need to comment and uncomment based on these factors.
   - After deploying chaincode we need to use chaincode in our SDK application developed in Node, for that just edit the `.env` file present in `./organizations/clientOrg/node-sdk-app` directory and comment or uncomment variables related to `chaincode_name`.
   - These changes needed to be done beforehand so that specific chaincode can be deployed and used.
   - `By Default Node based chaincode configs are applied everywhere.`

```bash
./scripts/deploySmartContract.sh
```

   - Check the Smartcontract tar file will be created at `packaging` stage.
   - Also check out new `dev-peer containers` built up and running there are known as `chaincode containers` with their specific `smartcontract versions`.

9. (*OPTIONAL STEP*) : For testing chaincode invocation. This will check if chaincode is working via `peer chaincode invoke` command. Also edit the `chaincode_name` variable in this script based on our chaincode type before executing.

```bash
./scripts/invokeContract.sh
```

   - Check if invoked transaction is `committed` or `failed` - if successfully committed then chaincode is fine and ready to handle request by our application.

10. Now we change our directory to this `./organizations/clientOrg/node-sdk-app` directory to run our application.
   ```bash
   cd organizations/clientOrg/node-sdk-app
   ```
- Installation of node modules packages. *(Node version must be v20.14)*
```bash
npm i
```
- Finally start our node server. 
```bash 
npm start
```

If server start smoothly without showing any error then -
   - Check out `./organizations/clientOrg/node-sdk-app/identity` directory containing `wallet` identities for our `admin` and `user`. These are generated as identities for our client application.
   - This newly created user identity generated via `fabric CA` will now be used by out application to invoke chaincode.
   - Finally our client app is ready to handle request and invoke chaincode so now test the application.

To access the CouchDB ledger UI on browser go to `http://localhost:5984/_utils/#` 

#### Fabric CA Certificate Renewal - [Document](https://docs.google.com/document/d/1eoL_KFoH2jLIeprtTKx73gT3Le-nTqMd_XN26-QyMYs/edit?usp=sharing)

## Additional AddOn Features
### Hyperledger Explorer

An `interactive` and `real-time` visualizations of our fabric blockchain and its data related insights in a user-friendly manner.

Run this script from `Fabric_NetworkApp` directory -

```bash
./scripts/start_explorer.sh
```
Now we can access the Explorer UI on browser with port **8080**.

If facing any error in accessing Explorer UI then check the container logs of explorer via `docker logs <container_name/Id>` command, there are two explorer containers one for explorer database and another one for main explorer. So check the main explorer container with name `explorer.mynetwork.com` and image name `ghcr.io/hyperledger-labs/explorer`.

### On Chain to Off Chain Data Sync

Syncing On Chain blocks data to Off Chain database for following below purpose -

- Handle `complex queries`.
- To create `analytics` and `statistical` dashboard therefore handle its `repeated query load` via Off Chain database. This reduces the On Chain ledger network load.

First Run the mongodb in a Dockerized way.

```bash
docker run -d -p 27017:27017 -v /var/mongo_offchaindb/:/data/db --name mongo_offchaindb mongo:8.0.10
```

Then edit this Enviroment variable - `ALLOW_OFFCHAIN_SYNC` in a .env file at app directory (`Fabric_NetworkApp/organizations/clientOrg/node-sdk-app/.env`) by default this variable is set to `false` to set it `true`. Now stop the node server and run it again after saving these changes.

Here MongoDB will run on the port **27017**. 

To view the data on GUI then checkout Compass, download and install - [MongoDB_Compass](https://www.mongodb.com/products/tools/compass)

`In case if we are running our own full non dockerized version of mongodb then we need to edit OFFCHAIN_MONGODB_ADDRESS environment variable in same .env file.`


## Performance

Insert throughput through the REST API for different orderer batch settings on each state database (1,000 unique inserts per run, 100 requests in flight, 3 runs per setting, 2 peers on one machine).

### CouchDB

![Insert TPS on CouchDB by batch size and batch timeout](./images/insert_tps_couchdb.svg)

### LevelDB

![Insert TPS on LevelDB by batch size and batch timeout](./images/insert_tps_leveldb.svg)

| Batch size / timeout | CouchDB TPS | LevelDB TPS |
|---|---:|---:|
| `10 / 2s` (original) | 117 | 176 |
| `50 / 2s` (best on both) | 183 | 210 |
| `500 / 2s` | 41 | 43 |


## Tech Stack

**Application Server:** NodeJS, Express

**Blockchain Backend:** Hyperledger Fabric, Chaincode (SmartContract), Docker, Shell Script

## Authors

- [@vikash-ftw](https://github.com/vikash-ftw)


## Feedback

Any feedback, reach out - vikashbatham97@gmail.com

## Stars 🌟

***If you loved my work then please leave a  Star ⭐ to this Repository.***

<a href="https://www.star-history.com/?repos=vikash-ftw%2Fhyperledger-fabric-v2&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=vikash-ftw/hyperledger-fabric-v2&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=vikash-ftw/hyperledger-fabric-v2&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=vikash-ftw/hyperledger-fabric-v2&type=date&legend=top-left" />
 </picture>
</a>