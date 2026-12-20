require('@nomicfoundation/hardhat-chai-matchers');
const { expect } = require('chai');
const { ethers } = require('hardhat');

const toBytes32 = (value) => ethers.keccak256(ethers.toUtf8Bytes(value));

describe('SupplyChain', function () {
  let contract;
  let owner;
  let recorder;
  let outsider;
  let farmer;
  let distributor;

  const PRODUCE_ID = 'AGRI-2026-TEST01';

  beforeEach(async function () {
    [owner, recorder, outsider, farmer, distributor] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('SupplyChain');
    contract = await Factory.deploy();
    await contract.waitForDeployment();
    await (await contract.grantRecorder(recorder.address)).wait();
  });

  it('grants the deployer and the configured recorder the RECORDER role', async function () {
    expect(await contract.recorders(owner.address)).to.equal(true);
    expect(await contract.recorders(recorder.address)).to.equal(true);
    expect(await contract.recorders(outsider.address)).to.equal(false);
    expect(await contract.totalBatches()).to.equal(0n);
  });

  it('registers a batch and stores its genesis event', async function () {
    const hash = toBytes32('registration');
    const tx = await contract
      .connect(recorder)
      .registerBatch(PRODUCE_ID, 1000000n, 'Nashik, Maharashtra', farmer.address, farmer.address, hash);
    await tx.wait();

    expect(await contract.isRegistered(PRODUCE_ID)).to.equal(true);
    const batch = await contract.getBatch(PRODUCE_ID);
    expect(batch.produceId).to.equal(PRODUCE_ID);
    expect(batch.producer).to.equal(farmer.address);
    expect(batch.currentOwner).to.equal(farmer.address);
    expect(batch.eventCount).to.equal(1n);
    expect(await contract.totalBatches()).to.equal(1n);

    const history = await contract.getHistory(PRODUCE_ID);
    expect(history.length).to.equal(1);
    expect(history[0].stage).to.equal('REGISTERED');
    expect(history[0].quantityGrams).to.equal(1000000n);
    expect(history[0].recordHash).to.equal(hash);
    expect(history[0].prevHash).to.equal(ethers.ZeroHash);
  });

  it('rejects duplicate produce ids', async function () {
    const hash = toBytes32('registration');
    await (
      await contract.connect(recorder).registerBatch(PRODUCE_ID, 1000000n, 'Farm', farmer.address, farmer.address, hash)
    ).wait();
    await expect(
      contract.connect(recorder).registerBatch(PRODUCE_ID, 500n, 'Farm', farmer.address, farmer.address, toBytes32('x'))
    ).to.be.revertedWithCustomError(contract, 'BatchAlreadyExists');
  });

  it('appends immutable events and links them with prevHash', async function () {
    await (
      await contract
        .connect(recorder)
        .registerBatch(PRODUCE_ID, 1000000n, 'Farm', farmer.address, farmer.address, toBytes32('reg'))
    ).wait();

    const collectionHash = toBytes32('collection-980');
    await (
      await contract
        .connect(recorder)
        .recordEvent(PRODUCE_ID, 'COLLECTED', 'COLLECTED', 980000n, 'Collection Centre', farmer.address, ethers.ZeroAddress, collectionHash)
    ).wait();

    const history = await contract.getHistory(PRODUCE_ID);
    expect(history.length).to.equal(2);
    expect(history[1].stage).to.equal('COLLECTED');
    expect(history[1].quantityGrams).to.equal(980000n);
    expect(history[1].prevHash).to.equal(history[0].recordHash);
    expect(history[0].quantityGrams).to.equal(1000000n); // untouched
    expect(await contract.verifyChain(PRODUCE_ID)).to.equal(true);
    expect(await contract.verifyRecord(PRODUCE_ID, 1, collectionHash)).to.equal(true);
    expect(await contract.verifyRecord(PRODUCE_ID, 1, toBytes32('forged'))).to.equal(false);
  });

  it('tracks ownership transfer when newOwner is supplied', async function () {
    await (
      await contract
        .connect(recorder)
        .registerBatch(PRODUCE_ID, 1000000n, 'Farm', farmer.address, farmer.address, toBytes32('reg'))
    ).wait();

    await (
      await contract
        .connect(recorder)
        .recordEvent(PRODUCE_ID, 'DISTRIBUTED', 'DISTRIBUTED', 970000n, 'Pune Hub', outsider.address, distributor.address, toBytes32('dist'))
    ).wait();

    const batch = await contract.getBatch(PRODUCE_ID);
    expect(batch.currentOwner).to.equal(distributor.address);
    expect(await contract.verifyChain(PRODUCE_ID)).to.equal(true);
  });

  it('blocks unauthorized writers and unregistered batches', async function () {
    await expect(
      contract
        .connect(outsider)
        .registerBatch(PRODUCE_ID, 1000n, 'Farm', outsider.address, outsider.address, toBytes32('x'))
    ).to.be.revertedWithCustomError(contract, 'NotRecorder');

    await expect(
      contract
        .connect(recorder)
        .recordEvent('AGRI-UNKNOWN', 'STORED', 'STORED', 1000n, 'Warehouse', recorder.address, ethers.ZeroAddress, toBytes32('x'))
    ).to.be.revertedWithCustomError(contract, 'BatchNotFound');

    await expect(contract.connect(outsider).grantRecorder(outsider.address)).to.be.revertedWithCustomError(
      contract,
      'NotContractOwner'
    );
  });

  it('rejects zero record hashes', async function () {
    await expect(
      contract
        .connect(recorder)
        .registerBatch(PRODUCE_ID, 1000n, 'Farm', farmer.address, farmer.address, ethers.ZeroHash)
    ).to.be.revertedWithCustomError(contract, 'InvalidRecordHash');
  });
});
