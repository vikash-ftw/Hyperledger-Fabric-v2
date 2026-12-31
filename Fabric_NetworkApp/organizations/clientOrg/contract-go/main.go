/*
SPDX-License-Identifier: Apache-2.0
*/

package main

import (
	"log"

	"contract-go/pkg"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

func main() {
	chaincode, err := contractapi.NewChaincode(&pkg.SmartContract{})
	if err != nil {
		log.Panicf("Error creating ProductSmartContract chaincode: %v", err)
	}

	if err := chaincode.Start(); err != nil {
		log.Panicf("Error starting ProductSmartContract chaincode: %v", err)
	}
}
