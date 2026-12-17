import { AccountView } from "./account-view";

export const metadata = { title: "Account", description: "Your Mercury balances, vault positions and loans on Stellar testnet." };

export default function Account() {
  return <AccountView />;
}
