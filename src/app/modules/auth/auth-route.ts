import { Router } from "express";
import { AuthControllers } from "./auth-controller";
import auth from "../../middleware/auth";
import { USER_ROLE } from "../user/user-constant";

const router = Router();
router.post("/canvas/callback", AuthControllers.logInUser);

router.post(
    '/change-password',
    auth(
        USER_ROLE.user,
        USER_ROLE.admin
    ),
    AuthControllers.changePassword
);

router.post(
    '/forget-password',
    AuthControllers.forgetPassword
);

router.post(
    '/reset-password',
    AuthControllers.resetPassword
);

router.post(
    '/verify-reset-otp',
    AuthControllers.verifyResetOtp
);

router.post(
    '/resend-reset-code',
    AuthControllers.resendResetCode
);

// router.post(
//     '/resend-verify-code',
//     validateRequest(authValidations.resendResetCodeValidationSchema),
//     AuthControllers.resendResetCode
// );

router.delete('/delete-user', auth(USER_ROLE.user), AuthControllers.deleteUser)

export const AuthRoutes = router;