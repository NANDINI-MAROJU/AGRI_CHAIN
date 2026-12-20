/**
 * Deploys SupplyChain.sol to the Hardhat localhost network and publishes the
 * address + ABI to the backend (backend/config/contract.json) and to
 * blockchain/deployments/localhost.json.
 *
 * Usage:
 *   Terminal 1: npx hardhat node
 *   Terminal 2: npx hardhat run scripts/deploy.js --network localhost
 */
const fs = require('fs');
const path = require('path');
const hre = require('hardhat');

async function main() {
  const { ethers, network, artifacts } = hre;
  const [deployer, ...otherSigners] = await ethers.getSigners();

  // The backend relayer is the account that signs stage transactions after it
  // has checked the application-level role permissions. On the local Hardhat
  // network account #1 is used by default; override with RELAYER_ADDRESS.
  const relayerAddress =
    process.env.RELAYER_ADDRESS || (otherSigners[0] && otherSigners[0].address);

  console.log(`\nDeploying SupplyChain to network "${network.name}" ...`);
  console.log(`Deployer : ${deployer.address}`);

  const SupplyChain = await ethers.getContractFactory('SupplyChain');
  const contract = await SupplyChain.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const deploymentTx = contract.deploymentTransaction();
  const receipt = deploymentTx ? await deploymentTx.wait() : null;
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  console.log(`Contract : ${address}`);
  console.log(`Tx hash  : ${deploymentTx ? deploymentTx.hash : 'n/a'}`);
  console.log(`Block    : ${receipt ? receipt.blockNumber : 'n/a'}`);

  if (relayerAddress) {
    const already = await contract.recorders(relayerAddress);
    if (!already) {
      console.log(`Granting RECORDER role to relayer ${relayerAddress} ...`);
      const tx = await contract.grantRecorder(relayerAddress);
      await tx.wait();
    } else {
      console.log(`Relayer ${relayerAddress} already has the RECORDER role.`);
    }
  }

  const artifact = await artifacts.readArtifact('SupplyChain');
  const deployment = {
    contractName: 'SupplyChain',
    network: network.name,
    chainId,
    address,
    deployer: deployer.address,
    relayer: relayerAddress || null,
    deploymentTxHash: deploymentTx ? deploymentTx.hash : null,
    deploymentBlock: receipt ? receipt.blockNumber : null,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  const blockchainDir = path.join(__dirname, '..', 'deployments');
  fs.mkdirSync(blockchainDir, { recursive: true });
  const deploymentFile = path.join(blockchainDir, `${network.name}.json`);
  fs.writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
  console.log(`Saved deployment -> ${deploymentFile}`);

  // Publish address + ABI for the Node backend.
  const backendConfigDir = path.join(__dirname, '..', '..', 'backend', 'config');
  fs.mkdirSync(backendConfigDir, { recursive: true });
  const backendFile = path.join(backendConfigDir, 'contract.json');
  fs.writeFileSync(backendFile, JSON.stringify(deployment, null, 2));
  console.log(`Published ABI/address -> ${backendFile}`);

  // Keep deployment state for the localhost network fresh.
  const stateDir = path.join(__dirname, '..', 'deployments');
  fs.writeFileSync(
    path.join(stateDir, 'ready.json'),
    JSON.stringify({ address, chainId, deployedAt: deployment.deployedAt }, null, 2)
  );

  console.log('\nDeployment complete. Start the backend with `npm run dev` in backend/.\n');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
