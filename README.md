## ---- Steps to run Fabric v2.5 network ----

### **-- Fresh Setup on New Machine --**

- Check or Download the dependencies from here -> [Check_Dependencies_Doc](https://docs.google.com/document/d/1cF6vgNphqKYm4eFN2bJQcwKCz01P7u8SSJJ9oXDqGSs/edit?usp=sharing)

1. Make sure to remove files if any present under /var/fabric-data/ directory of your system.

2. Run _./loadFabricDependencies.sh_ -> to install all fabric binaries of specific version in your cloned project repo.

   - Check new folders created by running above script - bin, config and fabric-samples dir created.

3. Choose the state database by setting _STATE_DATABASE=couchdb_ or _leveldb_ in 'Fabric_NetworkApp/.env' (a value exported in your shell overrides it).
   - The choice is fixed when the ledger is created. _start_network.sh_ refuses to start an existing ledger with the other database.
   - To switch, run _./scripts/remove_network.sh_, delete /var/fabric-data and then start the network again. This deletes the ledger.
   - With _leveldb_ there are no CouchDB containers and the query APIs based on product owner and product name do not work.
   - CouchDB related configs of each _Peer_ are in 'Fabric_NetworkApp/docker/docker-compose-couch.yaml' file.
   - For more info follow this doc - [doc_link](https://hyperledger-fabric.readthedocs.io/en/release-2.5/couchdb_as_state_database.html)

> :memo: **Note:** We can generate crypto-materials via cryptogen(For testing and development purpose) or Fabric CA(For Production purpose) - We will use Fabric CA in our case.

> :memo: **Note:** From now on 'Fabric_NetworkApp' will be our project_home.

4. Run _./scripts/start_fabric-ca.sh_ from project_home dir -> to start fabric-ca containers needed for crypto-materials

   - Check new fabric ca containers will be up and running.
   - Also check fabric-ca (volume dir for fabric-ca containers) created under ./organizations

5. Run _./scripts/registerEnroll.sh_ from project_home -> to create crypto-materials for peers and orderers

   - Check out ordererOrganizations and peerOrganizations folders under ./organizations dir containing all crypto-materials related to peers and orderers.

6. Run _./organizations/ccp-generate.sh_ from project_home -> to create CCP(Common Connection Profile) files details under ./organizations/peerOrganizations dir

   - Check out ./organizations/peerOrganizations/org1.example.com/connection-org1.json and connection-org1.yaml files created by script

7. Run _./scripts/start_network.sh_ from project_home -> to create peers, orderers and couchDB and other containers

   - Check out new peers, orderers and couchDB containers up and running
   - Also check out /var/fabric-data/ folder (volume dir for all the created containers)
   - **Make sure none of the container goes in 'exit' state so wait for approx ~1min and then check containers**.

8. Run _./scripts/createChannel.sh_ from project_home -> to create a channel related files and join all peers on this channel

   - Check out ./channel-artifacts dir containing channel block file.

9. Run _./scripts/deploySmartContract.sh_ from project_home -> to build the chaincode image, then package, install, approve, commit (New Lifecycle 4 step process) for chaincode
    - The chaincode runs as a service: we start its containers ourselves, one for each peer, and the peers connect to them over the docker network.
    - Two chaincodes with the same functions are available, Node (default) and Go. To use the Go one, set _CHAINCODE_LANGUAGE=go_ in 'Fabric_NetworkApp/.env' (a value exported in your shell overrides it) and _CHAINCODE_NAME=smartcontract-go_ in the app's '.env'. **The Go one cannot be deployed at the moment, as it does not run as a service yet.**
    - Check out ./smartcontract-node.tar.gz or ./smartcontract-go.tar.gz (packaged chaincode file). It only holds the address of the chaincode containers and the CouchDB indexes, not the code.
    - Also check out new smartcontract-node-v1.peer0 and smartcontract-node-v1.peer1 docker containers up and running to handle chaincode invocation request
    - To upgrade after a code change, run it again with the channel name and the next version, for example _./scripts/deploySmartContract.sh mychannel 2_. The old containers keep serving and are removed after the new version is committed.
    - If a deploy fails, fix the problem and run it again with the same version.
    - _start_network.sh_, _stop_network.sh_, _restart_network.sh_ and _remove_network.sh_ handle the chaincode containers also.
    - **Make sure none of the container goes in 'exit' state so wait for approx ~1min and then check containers.**

10. (For Testing Chaincode invocation) Run _./scripts/invokeContract.sh_ from project_home -> to check if chaincode is working via 'peer chaincode invoke' command.

    - Check if invoked transaction is committed or failed - if committed then chaincode is fine and ready to handle app request

11. Now go to './organizations/clientOrg/node-sdk-app' directory for all the application related work

    - Run _npm install_ (Node version must be v24 or newer)
    - Now Run _npm run start_ (start our node server)
    - On first start the app registers and enrolls its own user (_ORG_USER_ID_ in the app's '.env') with the CA and keeps the key and certificate in its 'identity' folder. It renews the certificate by itself when 30 days or fewer remain.
    - The app uses the _fabric-ca-client_ program for this, from the 'bin' folder created in step 2. To run the app on another machine, install the same version there and set _FABRIC_CA_CLIENT_BIN_, _CA_ENDPOINT_, _CA_CERT_PATH_, _CRYPTO_PATH_ and _PEER_ENDPOINT_ in the app's '.env'.

12. Now our client app is ready to handle request and invoke chaincode -> Now test the controllers by hitting request to the server

    - All endpoints with example requests are listed at http://localhost:8000/api-docs (Swagger UI). Set _ENABLE_API_DOCS=false_ in the app's '.env' to turn it off.
    - With _leveldb_, set _STATE_DATABASE=leveldb_ in the app's '.env' also. The queries by owner and product name then return 501.

### **-- Fabric CA Certificate Renewal --** [Document](https://docs.google.com/document/d/1eoL_KFoH2jLIeprtTKx73gT3Le-nTqMd_XN26-QyMYs/edit?usp=sharing)

> :memo: **Note:** Skip step 2 (_RE_ENROLL_USER_ID_) of the document for v2.5, as the app renews its own user's cert.

### **-- Setup Hyperledger Explorer for Dashboard Monitoring --**

> :memo: **Note:** From now on 'fabric-explorer' directory under 'Fabric_NetworkApp' directory will be home for all the below mentioned changes.

1. Explorer joins the same docker network as the fabric network, named **fabric-network**. This name is set in every docker-compose file, so it does not depend on 'COMPOSE_PROJECT_NAME'.

2. The explorer's network is defined in **config.json** file under 'network-configs' key attribute, currently it is - "my-network"

   - For example -

   ```
   {
      "network-configs": {
         "my-network": {
            "name": "Explorer Test Network",
            "profile": "./connection-profile/explorer-profile.json"
         }
      },
      "license": "Apache-2.0"
   }
   ```

   - Under 'network-configs' -> "name" can be any name you want to give to your explorer dashboard like currently it is - "Explorer Test Network"

3. If you change the docker network name in fabric's docker-compose files then change it in **./docker-compose.yaml** file also.

4. Now go to the scripts directory in 'Project Home'.

   - To start explorer then run _./scripts/start_explorer.sh_
   - To stop explorer then run _./scripts/stop_explorer.sh_
   - To remove all explorer containers then run _./scripts/remove_explorer.sh_

5. Now open the explorer dashboard in browser on _port - 8080_.

6. If Explorer's service is not accessible on port 8080 -> Then there might be some issue so check the logs of fabric-explorer container.

   - It may be related to wrong docker network name. **So please check the fabric-explorer container logs**
   - Also after resolving the error, delete the volumes created by fabric explorer

     - These two volumes are:

       1. fabric_net_pgdata
       2. fabric_net_walletstore

     - So delete these two volumes by running 'docker volume rm' command available in docker. **(Only delete if you faced error in running Explorer service)**
     - Now recreate the explorer container as mentioned in step - 4.

**Please Star ⭐ This Repository.**