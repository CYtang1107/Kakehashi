// How the camera looks at the house: from above, far enough back that all of it is in the picture.
// One block is about a metre. The house is 8 by 6 with its middle at 0, the garden goes a little further.
export const FOV = 26;
export const START_YAW = -0.62;
export const TOWARD_EYE = [0, 0.717, 0.697] as const; // the way from the house to the camera
export const GARDEN = { w: 9.2, d: 7.2, round: 0.8 };
export const AIM = 0.74; // a little nearer than the middle: the near corner of the garden takes more room than the far one
const UP = Math.tan((FOV / 2) * (Math.PI / 180));
// shape: how wide the picture is for its height
export const standBack = (shape: number) => Math.max(5.05 / (UP * shape), 4.3 / UP);
