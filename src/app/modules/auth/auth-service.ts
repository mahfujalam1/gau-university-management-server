
import config from "../../config";
import bcrypt from 'bcrypt';
import sendEmail from "../../utilities/sendEmail";
import resetPasswordEmailBody from "../../mailTemplate/resetPasswordEmailBody";
import User from "../user/user-model";
import AppError from "../../error/appError";
import httpStatus from "http-status";
import { TUserRole } from "../user/user-interface";
import { createToken } from "../user/user.utils";
import { JwtPayload } from "jsonwebtoken";
import axios from "axios";
import jwt from "jsonwebtoken";


const generateVerifyCode = (): number => {
  return Math.floor(100000 + Math.random() * 900000);
};

const logInUserIntoDB = async (code: string) => {
  if (!code) {
    throw new AppError(400, 'Authorization code is required');
  }

  /* --------------------------------
     1️⃣ Exchange auth code → token
  --------------------------------- */
  const tokenRes = await axios.post(
    config.canvas.token_url!,
    new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.canvas.client_id!,
      client_secret: config.canvas.client_secret!,
      redirect_uri: config.canvas.redirect_uri!,
      code,
    })
  );

  const { access_token, expires_in } = tokenRes.data;
  const headers = { Authorization: `Bearer ${access_token}` };

  /* --------------------------------
     2️⃣ Canvas user profile
  --------------------------------- */
  const { data: canvasUser } = await axios.get(
    `${config.canvas.api_base}/users/self/profile`,
    { headers }
  );

  /* --------------------------------
     3️⃣ Enrollments (ROLE SOURCE)
  --------------------------------- */
  const { data: enrollments } = await axios.get(
    `${config.canvas.api_base}/users/self/enrollments`,
    {
      headers,
      params: {
        state: ['active', 'invited'],
        per_page: 100,
      },
    }
  );
  console.log({enrollments, canvasUser});

  /* --------------------------------
     4️⃣ Resolve App Role (FINAL)
  --------------------------------- */
  const resolveRole = (): 'admin' | 'advisor' | 'student' | 'register' => {
    // 🔴 ADMIN
    if (
      enrollments.some(
        (e: any) =>
          e.role === 'AccountAdmin' ||
          e.type === 'AccountAdmin'
      )
    ) {
      return 'admin';
    }

    // 🟡 TEACHER
    if (enrollments.some((e: any) => e.type === 'TeacherEnrollment')) {
      return 'advisor';
    }

    // 🟢 STUDENT
    if (enrollments.some((e: any) => e.type === 'StudentEnrollment')) {
      return 'student';
    }

    // 🔵 TA / DESIGNER / OBSERVER
    if (
      enrollments.some((e: any) =>
        ['TaEnrollment', 'DesignerEnrollment', 'ObserverEnrollment'].includes(
          e.type
        )
      )
    ) {
      return 'register';
    }

    return 'student';
  };

  const role = resolveRole();

  /* --------------------------------
     5️⃣ Issue JWT
  --------------------------------- */
  const jwtToken = jwt.sign(
    {
      userId: canvasUser.id,
      email: canvasUser.primary_email,
      role,
      canvasAccessToken: access_token,
    },
    config.jwt_access_secret!,
    { expiresIn: '7d' }
  );

  /* --------------------------------
     6️⃣ Final Response
  --------------------------------- */
  return {
    success: true,
    access_token: jwtToken,
    user: {
      id: canvasUser.id,
      name: canvasUser.name,
      email: canvasUser.primary_email,
      avatar: canvasUser.avatar_url,
      role,
    },
    canvas: {
      expires_in,
      access_token
    },
  };
};


const changePasswordIntoDB = async (
  userData: JwtPayload,
  payload: {
    oldPassword: string;
    newPassword: string;
    confirmNewPassword: string;
  }
) => {
  if (payload.newPassword !== payload.confirmNewPassword) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Password and confirm password doesn't match"
    );
  }

  const user = await User.findById(userData.id);
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, 'This user does not exist');
  }
  if (user.isDeleted) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'This user is already deleted'
    );
  }
  if (user.isBlocked) {
    throw new AppError(httpStatus.FORBIDDEN, 'This user is blocked');
  }

  // Debugging: Log password comparison
  console.log('Comparing Passwords...');
  console.log('Old Password (Plain):', payload.oldPassword);
  console.log('Stored Password Hash:', user.password);

  const isMatched = await bcrypt.compare(payload.oldPassword, user.password);
  console.log('Password Match Result:', isMatched);

  if (!isMatched) {
    throw new AppError(httpStatus.FORBIDDEN, 'Password does not match');
  }

  // Hash the new password
  const newHashedPassword = await bcrypt.hash(
    payload.newPassword,
    Number(config.bcrypt_salt_rounds)
  );

  // Update the user's password
  await User.findOneAndUpdate(
    {
      _id: userData.id,
      role: userData.role,
    },
    {
      password: newHashedPassword,
      passwordChangedAt: new Date(),
    }
  );

  // Create new tokens
  const jwtPayload = {
    id: String(user._id),
    email: user.email,
    role: user.role as TUserRole,
  };

  const accessToken = createToken(
    jwtPayload,
    config.jwt_access_secret as string,
    config.jwt_access_expires_in
  );
  const refreshToken = createToken(
    jwtPayload,
    config.jwt_access_secret as string,
    config.jwt_access_expires_in
  );

  return {
    accessToken,
    refreshToken,
  };
};



// forgot password
const forgetPassword = async (email: string) => {
  const user = await User.findOne({ email: email });
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, 'This user does not exist');
  }
  if (user.isDeleted) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'This user is already deleted'
    );
  }
  if (user.isBlocked) {
    throw new AppError(httpStatus.FORBIDDEN, 'This user is blocked');
  }

  const resetCode = generateVerifyCode();
  await User.findOneAndUpdate(
    { email: email },
    {
      resetCode: resetCode,
      isResetVerified: false,
      codeExpireIn: new Date(Date.now() + 15 * 60000),
    }
  );

  sendEmail({
    email: user.email,
    subject: 'Reset password code',
    html: resetPasswordEmailBody('Dear', resetCode),
  });

  return null;
};


const verifyResetOtp = async (email: string, resetCode: number) => {
  const user = await User.findOne({ email: email });
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, 'This user does not exist');
  }
  if (user.isDeleted) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'This user is already deleted'
    );
  }
  if (user.isBlocked) {
    throw new AppError(httpStatus.FORBIDDEN, 'This user is blocked');
  }

  if (user.codeExpireIn < new Date(Date.now())) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Reset code is expire');
  }
  if (user.resetCode !== Number(resetCode)) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Reset code is invalid');
  }
  await User.findOneAndUpdate(
    { email: email },
    { isResetVerified: true },
    { new: true, runValidators: true }
  );
  return null;
};

// reset password
const resetPassword = async (payload: {
  email: string;
  password: string;
  confirmPassword: string;
}) => {
  if (payload.password !== payload.confirmPassword) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Password and confirm password doesn't match"
    );
  }
  const user = await User.findOne({ email: payload.email });
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, 'This user does not exist');
  }
  if (!user.isResetVerified) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      'You need to verify reset code before reset password'
    );
  }

  if (user.isDeleted) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'This user is already deleted'
    );
  }
  if (user.isBlocked) {
    throw new AppError(httpStatus.FORBIDDEN, 'This user is blocked');
  }

  //hash new password
  const newHashedPassword = await bcrypt.hash(
    payload.password,
    Number(config.bcrypt_salt_rounds)
  );
  // update the new password
  await User.findOneAndUpdate(
    {
      email: payload.email,
    },
    {
      password: newHashedPassword,
      passwordChangedAt: new Date(),
    }
  );
  const jwtPayload = {
    id: String(user!._id),
    email: user!.email,
    role: user!.role as TUserRole,
  };
  const accessToken = createToken(
    jwtPayload,
    config.jwt_access_secret as string,
    config.jwt_access_expires_in
  );
  const refreshToken = createToken(
    jwtPayload,
    config.jwt_access_secret as string,
    config.jwt_access_expires_in
  );

  return { accessToken, refreshToken };
};

const resendResetCode = async (email: string) => {
  const user = await User.findOne({ email: email });
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, 'This user does not exist');
  }
  if (user.isDeleted) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'This user is already deleted'
    );
  }
  if (user.isBlocked) {
    throw new AppError(httpStatus.FORBIDDEN, 'This user is blocked');
  }

  const resetCode = generateVerifyCode();
  await User.findOneAndUpdate(
    { email: email },
    {
      resetCode: resetCode,
      isResetVerified: false,
      codeExpireIn: new Date(Date.now() + 15 * 60000),
    }
  );
  sendEmail({
    email: user.email,
    subject: 'Reset password code',
    html: resetPasswordEmailBody('Dear', resetCode),
  });

  return null;
};


const resendVerifyCode = async (email: string) => {
  const user = await User.findOne({ email: email });
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, 'This user does not exist');
  }
  if (user.isDeleted) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'This user is already deleted'
    );
  }
  if (user.isBlocked) {
    throw new AppError(httpStatus.FORBIDDEN, 'This user is blocked');
  }

  const verifyCode = generateVerifyCode();
  await User.findOneAndUpdate(
    { email: email },
    {
      verifyCode: verifyCode,
      isVerified: false,
      codeExpireIn: new Date(Date.now() + 5 * 60000),
    }
  );
  sendEmail({
    email: user.email,
    subject: 'Reset password code',
    html: resetPasswordEmailBody('Dear', verifyCode),
  });

  return null;
};


const deleteUser = async (userId: string) => {
  const user = await User.findById(userId);

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User Not Found!");
  }

  const result = await User.findByIdAndDelete(userId);

  if (!result) {
    throw new AppError(httpStatus.INTERNAL_SERVER_ERROR, "Failed to delete user.");
  }

  return result;
};

export const AuthServices = {
  logInUserIntoDB,
  forgetPassword,
  resendResetCode,
  resendVerifyCode,
  resetPassword,
  verifyResetOtp,
  changePasswordIntoDB,
  deleteUser
};
