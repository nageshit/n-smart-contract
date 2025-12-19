// ============================================================================
// PART 2: HARDHAT TEST FILE
// ============================================================================
/*
JAVASCRIPT/HARDHAT TEST CODE - Save as "test/FlightDelayInsurance.test.js"
RUN WITH: npx hardhat test
*/

const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("FlightDelayInsurance", function () {
    let flightInsurance;
    let owner;
    let customer1;
    let customer2;
    let nonOwner;

    // Setup: Deploy contract before each test
    beforeEach(async function () {
        // Get signers (accounts)
        [owner, customer1, customer2, nonOwner] = await ethers.getSigners();

        // Deploy contract
        const FlightDelayInsurance = await ethers.getContractFactory("FlightDelayInsurance");
        flightInsurance = await FlightDelayInsurance.deploy();
    });

    // ========================================================================
    // TEST SUITE 1: POLICY CREATION
    // ========================================================================
    describe("Policy Creation", function () {
        
        it("Should allow customer to buy a valid policy", async function () {
            const premium = ethers.parseEther("1.0");      // 1 ETH
            const payout = ethers.parseEther("10.0");      // 10 ETH
            const flightNumber = "UA456";

            // Customer buys policy
            const tx = await flightInsurance.connect(customer1).buyPolicy(flightNumber, payout, {
                value: premium
            });

            // Check event was emitted
            await expect(tx).to.emit(flightInsurance, "PolicyCreated")
                .withArgs(0, customer1.address, flightNumber, premium, payout);

            // Check policy counter incremented
            expect(await flightInsurance.policyCounter()).to.equal(1);

            // Check contract received funds
            expect(await flightInsurance.getContractBalance()).to.equal(premium);
        });

        it("Should reject policy with zero premium", async function () {
            const payout = ethers.parseEther("10.0");

            await expect(
                flightInsurance.connect(customer1).buyPolicy("UA456", payout, { value: 0 })
            ).to.be.revertedWith("Premium must be greater than 0");
        });

        it("Should reject policy where payout <= premium", async function () {
            const premium = ethers.parseEther("1.0");
            const payout = ethers.parseEther("1.0");  // Same as premium

            await expect(
                flightInsurance.connect(customer1).buyPolicy("UA456", payout, { value: premium })
            ).to.be.revertedWith("Payout must exceed premium");
        });

        it("Should allow multiple customers to buy policies", async function () {
            const premium1 = ethers.parseEther("1.0");
            const payout1 = ethers.parseEther("10.0");
            
            const premium2 = ethers.parseEther("2.0");
            const payout2 = ethers.parseEther("15.0");

            // Customer 1 buys policy
            await flightInsurance.connect(customer1).buyPolicy("UA456", payout1, { value: premium1 });

            // Customer 2 buys policy
            await flightInsurance.connect(customer2).buyPolicy("AA789", payout2, { value: premium2 });

            // Check both policies exist
            expect(await flightInsurance.policyCounter()).to.equal(2);
            
            const totalBalance = ethers.parseEther("3.0");
            expect(await flightInsurance.getContractBalance()).to.equal(totalBalance);
        });

        it("Should store policy details correctly", async function () {
            const premium = ethers.parseEther("1.0");
            const payout = ethers.parseEther("10.0");
            const flightNumber = "BA200";

            await flightInsurance.connect(customer1).buyPolicy(flightNumber, payout, { value: premium });

            const policy = await flightInsurance.getPolicy(0);

            expect(policy.holder).to.equal(customer1.address);
            expect(policy.flight).to.equal(flightNumber);
            expect(policy.premium).to.equal(premium);
            expect(policy.payout).to.equal(payout);
            expect(policy.active).to.equal(true);
            expect(policy.paid).to.equal(false);
        });
    });

    // ========================================================================
    // TEST SUITE 2: FLIGHT DELAY CLAIMS
    // ========================================================================
    describe("Flight Delay Claims", function () {

        beforeEach(async function () {
            // Customer buys policy before each test in this suite
            const premium = ethers.parseEther("1.0");
            const payout = ethers.parseEther("10.0");
            await flightInsurance.connect(customer1).buyPolicy("UA456", payout, { value: premium });
        });

        it("Should pay claim when flight is delayed", async function () {
            const payout = ethers.parseEther("10.0");

            // Get customer's balance before claim
            const balanceBefore = await ethers.provider.getBalance(customer1.address);

            // Owner submits flight delay
            const tx = await flightInsurance.connect(owner).submitFlightDelay(0, true);

            // Check event emitted
            await expect(tx).to.emit(flightInsurance, "ClaimPaid")
                .withArgs(0, customer1.address, payout);

            // Check customer received payout
            const balanceAfter = await ethers.provider.getBalance(customer1.address);
            expect(balanceAfter - balanceBefore).to.equal(payout);

            // Check policy is marked as paid
            const policy = await flightInsurance.getPolicy(0);
            expect(policy.paid).to.equal(true);
            expect(policy.active).to.equal(false);

            // Check contract balance decreased
            expect(await flightInsurance.getContractBalance()).to.equal(0);
        });

        it("Should not pay claim when flight is not delayed", async function () {
            const balanceBefore = await ethers.provider.getBalance(customer1.address);

            // Owner submits flight NOT delayed
            await flightInsurance.connect(owner).submitFlightDelay(0, false);

            // Customer should NOT receive payout
            const balanceAfter = await ethers.provider.getBalance(customer1.address);
            expect(balanceAfter).to.equal(balanceBefore);

            // Policy should still be active
            const policy = await flightInsurance.getPolicy(0);
            expect(policy.paid).to.equal(false);
            expect(policy.active).to.equal(true);
        });

        it("Should only allow owner to submit flight delay", async function () {
            await expect(
                flightInsurance.connect(nonOwner).submitFlightDelay(0, true)
            ).to.be.revertedWith("Only owner can submit delays");
        });

        it("Should reject claim for non-existent policy", async function () {
            await expect(
                flightInsurance.connect(owner).submitFlightDelay(999, true)
            ).to.be.revertedWith("Policy does not exist");
        });

        it("Should reject double claim payment", async function () {
            // First claim payment
            await flightInsurance.connect(owner).submitFlightDelay(0, true);

            // Try to claim again
            await expect(
                flightInsurance.connect(owner).submitFlightDelay(0, true)
            ).to.be.revertedWith("Claim already paid");
        });

        it("Should reject claim on inactive policy", async function () {
            // Cancel the policy
            await flightInsurance.connect(customer1).cancelPolicy(0);

            // Try to submit delay claim
            await expect(
                flightInsurance.connect(owner).submitFlightDelay(0, true)
            ).to.be.revertedWith("Policy is not active");
        });
    });

    // ========================================================================
    // TEST SUITE 3: POLICY CANCELLATION
    // ========================================================================
    describe("Policy Cancellation", function () {

        beforeEach(async function () {
            const premium = ethers.parseEther("1.0");
            const payout = ethers.parseEther("10.0");
            await flightInsurance.connect(customer1).buyPolicy("UA456", payout, { value: premium });
        });

        it("Should allow policy holder to cancel and get refund", async function () {
            const premium = ethers.parseEther("1.0");
            const balanceBefore = await ethers.provider.getBalance(customer1.address);

            // Customer cancels
            const tx = await flightInsurance.connect(customer1).cancelPolicy(0);

            // Check event emitted
            await expect(tx).to.emit(flightInsurance, "PolicyCancelled").withArgs(0);

            // Check refund received
            const balanceAfter = await ethers.provider.getBalance(customer1.address);
            expect(balanceAfter - balanceBefore).to.be.closeTo(premium, ethers.parseEther("0.01"));

            // Check policy is inactive
            const policy = await flightInsurance.getPolicy(0);
            expect(policy.active).to.equal(false);
        });

        it("Should reject cancellation by non-policy holder", async function () {
            await expect(
                flightInsurance.connect(customer2).cancelPolicy(0)
            ).to.be.revertedWith("Only policy holder can cancel");
        });

        it("Should reject cancellation of already paid claim", async function () {
            // Submit delay and pay claim
            await flightInsurance.connect(owner).submitFlightDelay(0, true);

            // Try to cancel
            await expect(
                flightInsurance.connect(customer1).cancelPolicy(0)
            ).to.be.revertedWith("Cannot cancel paid claim");
        });

        it("Should reject cancellation of inactive policy", async function () {
            // Cancel once
            await flightInsurance.connect(customer1).cancelPolicy(0);

            // Try to cancel again
            await expect(
                flightInsurance.connect(customer1).cancelPolicy(0)
            ).to.be.revertedWith("Policy is not active");
        });
    });

    // ========================================================================
    // TEST SUITE 4: QUERY FUNCTIONS
    // ========================================================================
    describe("Query Functions", function () {

        it("Should return correct policy details", async function () {
            const premium = ethers.parseEther("2.5");
            const payout = ethers.parseEther("25.0");
            const flightNumber = "SW300";

            await flightInsurance.connect(customer1).buyPolicy(flightNumber, payout, { value: premium });

            const policy = await flightInsurance.getPolicy(0);

            expect(policy.holder).to.equal(customer1.address);
            expect(policy.flight).to.equal(flightNumber);
            expect(policy.premium).to.equal(premium);
            expect(policy.payout).to.equal(payout);
            expect(policy.active).to.equal(true);
            expect(policy.paid).to.equal(false);
        });

        it("Should return correct contract balance", async function () {
            const premium1 = ethers.parseEther("1.0");
            const premium2 = ethers.parseEther("2.0");
            const payout = ethers.parseEther("10.0");

            await flightInsurance.connect(customer1).buyPolicy("UA456", payout, { value: premium1 });
            await flightInsurance.connect(customer2).buyPolicy("AA789", payout, { value: premium2 });

            const balance = await flightInsurance.getContractBalance();
            expect(balance).to.equal(ethers.parseEther("3.0"));
        });

        it("Should reject query for non-existent policy", async function () {
            await expect(
                flightInsurance.getPolicy(999)
            ).to.be.revertedWith("Policy does not exist");
        });
    });

    // ========================================================================
    // TEST SUITE 5: INTEGRATION TESTS
    // ========================================================================
    describe("Integration Tests", function () {

        it("Should handle complete workflow: buy -> delay -> receive", async function () {
            const premium = ethers.parseEther("1.0");
            const payout = ethers.parseEther("10.0");

            // Step 1: Customer buys policy
            await flightInsurance.connect(customer1).buyPolicy("UA456", payout, { value: premium });
            expect(await flightInsurance.getContractBalance()).to.equal(premium);

            // Step 2: Owner submits flight delay
            const balanceBefore = await ethers.provider.getBalance(customer1.address);
            await flightInsurance.connect(owner).submitFlightDelay(0, true);

            // Step 3: Verify payout was received
            const balanceAfter = await ethers.provider.getBalance(customer1.address);
            expect(balanceAfter - balanceBefore).to.equal(payout);

            // Step 4: Verify policy state
            const policy = await flightInsurance.getPolicy(0);
            expect(policy.paid).to.equal(true);
            expect(policy.active).to.equal(false);

            // Step 5: Verify contract balance is empty
            expect(await flightInsurance.getContractBalance()).to.equal(0);
        });

        it("Should handle multiple policies with selective payouts", async function () {
            const premium = ethers.parseEther("1.0");
            const payout = ethers.parseEther("10.0");

            // Buy 3 policies
            await flightInsurance.connect(customer1).buyPolicy("UA456", payout, { value: premium });
            await flightInsurance.connect(customer2).buyPolicy("AA789", payout, { value: premium });
            await flightInsurance.connect(customer1).buyPolicy("SW300", payout, { value: premium });

            expect(await flightInsurance.getContractBalance()).to.equal(ethers.parseEther("3.0"));

            // Only policy 0 and 2 are delayed
            await flightInsurance.connect(owner).submitFlightDelay(0, true);
            await flightInsurance.connect(owner).submitFlightDelay(1, false);
            await flightInsurance.connect(owner).submitFlightDelay(2, true);

            // Check final balance (3 ETH premium - 2 * 10 ETH payout = -17 ETH shortfall)
            // This test shows the contract would need more funds in reality
            expect(await flightInsurance.getContractBalance()).to.equal(
                ethers.parseEther("3.0") - ethers.parseEther("20.0")
            );
        });
    });
});