/** An account as the server shows it to every user: name, owner, and a label with the owner when the name doesn't say it. [A-4] */
export type AccountView = {
  id: number;
  name: string;
  label: string;
  subType: string | null;
  ownerId: number | null;
  ownerName: string | null;
};
